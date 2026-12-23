// Rien's settings, in a panel inside the window. It fills itself from the menus
// of the app and its plugins, so whatever a menu offers is here too.
import { join } from 'node:path';

import prompt from 'custom-electron-prompt';
import {
  type BrowserWindow,
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions,
  WebContentsView,
} from 'electron';
import is from 'electron-is';
import { deepEqual } from 'fast-equals';
import { allPlugins } from 'virtual:plugins';

import * as config from '@/config';
import { t } from '@/i18n';
import { pluginMenu } from '@/loader/menu';
import { mainMenuTemplate, refreshMenu } from '@/menu';
import { pluginSections, sectionOf } from '@/menu-sections';
import promptOptions from '@/providers/prompt-options';
import { registerCallback, SongInfoEvent } from '@/providers/song-info';
import {
  act,
  colorItem,
  labelsOf,
  type Path,
  sliderItem,
  viewOf,
} from '@/utils/menu-view';

// The page's top bar and the player stay in sight
const place = { narrowest: 380, top: 92, bottom: 98, side: 12 };

type Look = (typeof config.defaultConfig)['options']['settingsPanel'];
const lookNow = (): Look => ({
  ...config.defaultConfig.options.settingsPanel,
  ...config.get('options.settingsPanel'),
});

let window: BrowserWindow | undefined;
let view: WebContentsView | undefined;
let cover = '';

// A small window gives the panel all its room
const isSmall = (width: number, height: number) => height < 520 || width < 560;

const layOut = () => {
  if (!view || !window || window.isDestroyed()) return;
  const [width, height] = window.getContentSize();
  const small = isSmall(width, height);
  const look = lookNow();
  const { webContents } = view;
  webContents.setZoomFactor(look.zoom / 100);
  const wide = Math.min(
    Math.max(look.width, place.narrowest),
    width - place.side * 2,
  );
  view.setBackgroundColor(look.background);
  if (small || look.full) {
    // The player stays in reach, but for a window without room for both
    view.setBorderRadius(0);
    view.setBounds({
      x: 0,
      y: 0,
      width,
      height: small ? height : height - place.bottom,
    });
  } else {
    view.setBorderRadius(18);
    view.setBounds({
      x: look.side === 'left' ? place.side : width - wide - place.side,
      y: place.top,
      width: wide,
      height: height - place.top - place.bottom,
    });
  }
  webContents.send('peard:settings-look', {
    ...look,
    // What shows, for a drag to start from
    width: wide,
    small,
    // The window's own buttons lie over its top left corner
    lights: is.macOS() && (small || look.full),
  });
};

// The menu bar shows the same settings. Not at every step of a slider.
let menuTimer: NodeJS.Timeout | undefined;
const updateMenus = (win = window) => {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(() => {
    if (win && !win.isDestroyed()) refreshMenu(win);
  }, 600);
};

const changeLook = (change: Partial<Look>) => {
  config.set('options.settingsPanel', { ...lookNow(), ...change });
  layOut();
};

/** The panel's own options, for the menu and for the panel itself */
export const settingsPanelMenu = (
  win: BrowserWindow,
): MenuItemConstructorOptions[] => {
  const look = lookNow();
  // From the menu bar too, before the panel was ever open
  const change = (to: Partial<Look>) => {
    changeLook(to);
    updateMenus(win);
  };
  const label = (key: string) => t(`main.menu.settings-panel.${key}`);
  const color = (key: 'accent' | 'background') =>
    colorItem(
      label(key),
      { value: look[key], set: (value) => change({ [key]: value }) },
      async () => {
        const text = await prompt(
          {
            title: label(key),
            label: label('color-prompt'),
            type: 'input',
            value: look[key],
            ...promptOptions(),
          },
          win,
        );
        if (typeof text === 'string' && /^#[\da-f]{6}$/i.test(text.trim())) {
          change({ [key]: text.trim() });
        }
      },
    );
  const { accent, background } = config.defaultConfig.options.settingsPanel;
  return [
    sliderItem(label('zoom'), {
      value: look.zoom,
      min: 80,
      max: 200,
      step: 10,
      unit: '%',
      presets: [90, 100, 120, 150],
      set: (zoom) => change({ zoom }),
    }),
    color('accent'),
    color('background'),
    {
      label: label('site-colors'),
      visible: look.accent !== accent || look.background !== background,
      click: () => change({ accent, background }),
    },
  ];
};

const close = () => {
  if (!view) return;
  const { webContents } = view;
  if (window && !window.isDestroyed()) {
    window.contentView.removeChildView(view);
    window.webContents.focus();
  }
  view = undefined;
  webContents.close();
};

/** Opens the panel, or closes the open one */
export const toggleSettingsPanel = (win: BrowserWindow) => {
  if (view) {
    close();
    return;
  }
  if (window !== win) {
    window = win;
    win.on('resize', layOut);
    win.on('closed', () => {
      // The window doesn't take its views along
      view?.webContents.close();
      view = undefined;
      window = undefined;
    });
  }
  // Built next to the main process's code by build:settings
  const folder = join(import.meta.dirname, '..', 'settings');
  view = new WebContentsView({
    webPreferences: {
      preload: join(folder, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  const { webContents } = view;
  webContents.on('will-navigate', (event) => event.preventDefault());
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.contentView.addChildView(view);
  layOut();
  // The size of the text is the page's: it goes with each load
  webContents.on('did-finish-load', layOut);
  webContents.loadFile(join(folder, 'index.html'));
  webContents.focus();
};

const general = 'general';
const templateOf = async (id: string) => {
  if (id !== general) return (await pluginMenu(id, window!)) ?? [];
  const options = (await mainMenuTemplate(window!)).find(
    ({ label }) => label === t('main.menu.options.label'),
  )?.submenu;
  return Array.isArray(options) ? options : [];
};

const list = async () => {
  const plugins = await Promise.all(
    Object.entries(await allPlugins()).map(async ([id, plugin]) => ({
      id,
      section: sectionOf(id),
      name: plugin.name?.() ?? id,
      description: plugin.description?.() ?? '',
      enabled: await config.plugins.isEnabled(id),
      restarts: !!plugin.restartNeeded,
      options: !!plugin.menu,
    })),
  );
  return plugins.sort((a, b) => a.name.localeCompare(b.name));
};

// What a plugin's settings were before the last change of several at once
let undo: { id: string; before: object } | undefined;
const settingsOf = (id: string) =>
  structuredClone(
    config.get(`plugins.${id}`) as Record<string, unknown> | undefined,
  ) ?? {};

export const setupSettingsPanel = () => {
  // The music page's bridge reaches the same handlers
  const guard = (event: IpcMainEvent | IpcMainInvokeEvent) => {
    if (!view || event.sender !== view.webContents) {
      throw new Error('Not the settings panel');
    }
  };
  const known = async (id: unknown) => {
    const name = String(id);
    if (name !== general && !Object.hasOwn(await allPlugins(), name)) {
      throw new Error('No such plugin');
    }
    return name;
  };
  const optionsOf = async (id: string) => ({
    items: viewOf(await templateOf(id)),
    // For the preview of a plugin that has one
    config:
      id === general
        ? undefined
        : {
            ...(await allPlugins())[id].config,
            ...(config.get(`plugins.${id}`) as object | undefined),
          },
  });

  ipcMain.handle('peard:settings-load', async (event) => {
    guard(event);
    return {
      plugins: await list(),
      sections: [
        [general, t('main.menu.options.label')],
        ...Object.keys(pluginSections).map((section) => [
          section,
          t(`main.menu.plugins.sections.${section}`),
        ]),
      ],
      cover,
      // Raw, for the panel to fill in
      text: t('main.dialog.settings', {
        returnObjects: true,
        skipInterpolation: true,
      }),
    };
  });
  ipcMain.handle('peard:settings-options', async (event, id: unknown) => {
    guard(event);
    return optionsOf(await known(id));
  });
  ipcMain.handle(
    'peard:settings-act',
    async (
      event,
      id: unknown,
      path: unknown,
      label: unknown,
      value: unknown,
    ) => {
      guard(event);
      const name = await known(id);
      if (!Array.isArray(path)) return undefined;
      const before = settingsOf(name);
      await act(
        await templateOf(name),
        path as Path,
        label,
        value,
        window,
        window?.webContents,
      );
      updateMenus();
      // One or two are what the listener just touched. A plugin's first change
      // also writes its defaults down.
      const old = { ...(await allPlugins())[name]?.config, ...before };
      const changed = Object.entries(settingsOf(name)).filter(
        ([key, value]) => !deepEqual(old[key as keyof typeof old], value),
      );
      const many = name !== general && changed.length > 2;
      // An older one would take this change back as well
      undo = many ? { id: name, before } : undefined;
      return { ...(await optionsOf(name)), many };
    },
  );
  ipcMain.handle(
    'peard:settings-enable',
    async (event, id: unknown, on: unknown) => {
      guard(event);
      const name = await known(id);
      if (on === true) config.plugins.enable(name);
      else config.plugins.disable(name);
      updateMenus();
      return list();
    },
  );
  ipcMain.handle('peard:settings-reset', async (event, id: unknown) => {
    guard(event);
    const name = await known(id);
    if (name === general) return undefined;
    const enabled = await config.plugins.isEnabled(name);
    undo = { id: name, before: settingsOf(name) };
    const defaults = (await allPlugins())[name].config;
    config.set(`plugins.${name}`, { ...defaults, enabled });
    updateMenus();
    return optionsOf(name);
  });
  ipcMain.handle('peard:settings-undo', async (event) => {
    guard(event);
    if (!undo) return undefined;
    const { id, before } = undo;
    undo = undefined;
    // The switch may have moved since
    const enabled = await config.plugins.isEnabled(id);
    config.set(`plugins.${id}`, { ...before, enabled });
    updateMenus();
    return { id, ...(await optionsOf(id)) };
  });
  // The labels of every plugin's options, for the search
  ipcMain.handle('peard:settings-words', async (event) => {
    guard(event);
    const labels = await Promise.all(
      Object.keys(await allPlugins()).map(async (id) => [
        id,
        await templateOf(id).then(
          (template) => labelsOf(viewOf(template)),
          () => [],
        ),
      ]),
    );
    return Object.fromEntries(labels) as Record<string, string[]>;
  });
  ipcMain.on('peard:settings-look', (event, change: unknown) => {
    guard(event);
    const { side, full, width } = (change ?? {}) as Partial<Look>;
    changeLook({
      ...((side === 'left' || side === 'right') && { side }),
      ...(typeof full === 'boolean' && { full }),
      ...(typeof width === 'number' &&
        width >= place.narrowest && { width: Math.round(width) }),
    });
  });
  ipcMain.on('peard:settings-close', (event) => {
    guard(event);
    close();
  });
  registerCallback(({ imageSrc }, event) => {
    if (event === SongInfoEvent.TimeChanged || !imageSrc) return;
    if (imageSrc === cover) return;
    cover = imageSrc;
    view?.webContents.send('peard:settings-cover', cover);
  });
};
