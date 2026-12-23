// Rien's settings, in a panel inside the window. It fills itself from the menus
// of the app and its plugins, so whatever a menu offers is here too.
import { join } from 'node:path';

import {
  type BrowserWindow,
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  WebContentsView,
} from 'electron';
import { allPlugins } from 'virtual:plugins';

import * as config from '@/config';
import { t } from '@/i18n';
import { pluginMenu } from '@/loader/menu';
import { mainMenuTemplate, refreshMenu } from '@/menu';
import { pluginSections, sectionOf } from '@/menu-sections';
import { registerCallback, SongInfoEvent } from '@/providers/song-info';
import { act, type Path, viewOf } from '@/utils/menu-view';

// The page's top bar and the player stay in sight
const place = { width: 460, top: 92, bottom: 98, side: 12 };

let window: BrowserWindow | undefined;
let view: WebContentsView | undefined;
let cover = '';

const layOut = () => {
  if (!view || !window || window.isDestroyed()) return;
  const [width, height] = window.getContentSize();
  // A small window gives it all its room
  const small = height < 520 || width < 560;
  const wide = Math.min(place.width, width - (small ? 0 : place.side * 2));
  const top = small ? 0 : place.top;
  view.setBorderRadius(small ? 0 : 18);
  view.setBounds({
    x:
      config.get('options.settingsSide') === 'left'
        ? small
          ? 0
          : place.side
        : width - wide - (small ? 0 : place.side),
    y: top,
    width: wide,
    height: height - top - (small ? 0 : place.bottom),
  });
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
  view.setBackgroundColor('#141414');
  const { webContents } = view;
  webContents.on('will-navigate', (event) => event.preventDefault());
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.contentView.addChildView(view);
  layOut();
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

// The menu bar shows the same settings. Not at every step of a slider.
let menuTimer: NodeJS.Timeout | undefined;
const updateMenus = () => {
  clearTimeout(menuTimer);
  menuTimer = setTimeout(() => {
    if (window && !window.isDestroyed()) refreshMenu(window);
  }, 600);
};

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
      side: config.get('options.settingsSide'),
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
      await act(
        await templateOf(name),
        path as Path,
        label,
        value,
        window,
        window?.webContents,
      );
      updateMenus();
      return optionsOf(name);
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
    const defaults = (await allPlugins())[name].config;
    config.set(`plugins.${name}`, { ...defaults, enabled });
    updateMenus();
    return optionsOf(name);
  });
  ipcMain.on('peard:settings-side', (event, side: unknown) => {
    guard(event);
    config.set('options.settingsSide', side === 'left' ? 'left' : 'right');
    layOut();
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
