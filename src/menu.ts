import prompt from 'custom-electron-prompt';
import {
  app,
  type BrowserWindow,
  clipboard,
  dialog,
  Menu,
  type MenuItem,
  shell,
} from 'electron';
import is from 'electron-is';
import { satisfies } from 'semver';
import { languageNames } from 'virtual:i18n';
import { allPlugins } from 'virtual:plugins';

import { APPLICATION_NAME, setLanguage, t } from '@/i18n';

import * as config from './config';
import { getAllMenuTemplate, loadAllMenuPlugins } from './loader/menu';
import { pluginSections, sectionOf } from './menu-sections';
import { relaunch, restart } from './providers/app-controls';
import { openCookieEditor } from './providers/cookie-editor';
import { startingPages } from './providers/extracted-data';
import {
  allowProfiles,
  canReleaseProfileLock,
  openProfiles,
} from './providers/profiles';
import promptOptions from './providers/prompt-options';
import {
  applyProxy,
  hasProxy,
  nextExit,
  openExitsEditor,
  reopen,
} from './providers/proxy-exits';
import {
  settingsPanelMenu,
  toggleSettingsPanel,
} from './providers/settings-panel';
import { findTor, isTor, stopTor } from './providers/tor';
import { installYtmpc } from './providers/ytmpc';
import { cleanLink } from './utils/clean-link';
import {
  accountArgs,
  createGuestProfile,
  GUEST_SWITCH,
  guestArgs,
} from './utils/guest-profile';
import { isNamedProfile } from './utils/profiles';

import packageJson from '../package.json';

export type MenuTemplate = Electron.MenuItemConstructorOptions[];

// True only if in-app-menu was loaded on launch
const inAppMenuActive = await config.plugins.isEnabled('in-app-menu');

// A checkbox that turns an option on and off
const optionItem = (
  label: string,
  option: Parameters<typeof config.get>[0],
): Electron.MenuItemConstructorOptions => ({
  label: t(label),
  type: 'checkbox',
  checked: Boolean(config.get(option)),
  click: ({ checked }) => config.setMenuOption(option, checked),
});

export const refreshMenu = async (win: BrowserWindow) => {
  await setApplicationMenu(win);
  if (inAppMenuActive) {
    win.webContents.send('refresh-in-app-menu');
  }
};

const settingsItem = (win: BrowserWindow): MenuTemplate[number] => ({
  label: t('main.menu.settings'),
  accelerator: 'CmdOrCtrl+,',
  click: () => toggleSettingsPanel(win),
});

export const mainMenuTemplate = async (
  win: BrowserWindow,
): Promise<MenuTemplate> => {
  const innerRefreshMenu = () => refreshMenu(win);
  const { navigationHistory } = win.webContents;
  const guest = app.commandLine.hasSwitch(GUEST_SWITCH);
  const primary = !guest && !isNamedProfile(app.getPath('userData'));
  await loadAllMenuPlugins(win);

  const allPluginsStubs = await allPlugins();

  const labelOf = (id: string) => allPluginsStubs[id].name?.() ?? id;
  const availablePlugins = Object.keys(allPluginsStubs).sort((a, b) =>
    labelOf(a).localeCompare(labelOf(b)),
  );
  const templates = getAllMenuTemplate();
  const pluginMenus = await Promise.all(
    availablePlugins.map(
      async (id): Promise<Electron.MenuItemConstructorOptions> => {
        const { description, addedVersion } = allPluginsStubs[id];
        const isNew =
          !!addedVersion && satisfies(packageJson.version, addedVersion);
        const enabled = await config.plugins.isEnabled(id);
        const item = {
          label: labelOf(id),
          sublabel: isNew ? t('main.menu.plugins.new') : undefined,
          toolTip: description?.(),
        };
        const toggle: Electron.MenuItemConstructorOptions = {
          type: 'checkbox',
          checked: enabled,
          click({ checked }) {
            if (checked) config.plugins.enable(id);
            else config.plugins.disable(id);
            innerRefreshMenu();
          },
        };
        if (!enabled || !templates[id]) return { ...item, ...toggle };
        return {
          ...item,
          submenu: [
            { ...toggle, label: t('main.menu.plugins.enabled') },
            { type: 'separator' },
            ...templates[id],
          ],
        };
      },
    ),
  );
  // The plugins in sections, each under its title. Titles exist in macOS 14
  // and later; elsewhere a greyed item stands in.
  const pluginSubmenu = Object.keys(pluginSections).flatMap((section) => {
    const items = pluginMenus.filter(
      (_, index) => sectionOf(availablePlugins[index]) === section,
    );
    if (items.length === 0) return [];
    const label = t(`main.menu.plugins.sections.${section}`);
    const title: Electron.MenuItemConstructorOptions =
      is.macOS() && Number(process.getSystemVersion().split('.')[0]) >= 14
        ? { type: 'header', label }
        : { label, enabled: false };
    return [{ type: 'separator' } as const, title, ...items];
  });

  return [
    {
      label: t('main.menu.plugins.label'),
      submenu: [settingsItem(win), ...pluginSubmenu],
    },
    {
      label: t('main.menu.options.label'),
      submenu: [
        {
          label: t('main.dialog.profiles.menu'),
          visible: allowProfiles(),
          enabled: app.hasSingleInstanceLock(),
          click() {
            openProfiles(win, innerRefreshMenu);
          },
        },
        {
          label: t('main.menu.settings-panel.label'),
          submenu: settingsPanelMenu(win),
        },
        optionItem(
          'main.menu.options.submenu.resume-on-start',
          'options.resumeOnStart',
        ),
        {
          label: t('main.menu.options.submenu.starting-page.label'),
          submenu: (() => {
            const subMenuArray: Electron.MenuItemConstructorOptions[] =
              Object.keys(startingPages).map((name) => ({
                label: name,
                type: 'radio',
                checked: config.get('options.startingPage') === name,
                click() {
                  config.set('options.startingPage', name);
                },
              }));
            subMenuArray.unshift({
              label: t('main.menu.options.submenu.starting-page.unset'),
              type: 'radio',
              checked: config.get('options.startingPage') === '',
              click() {
                config.set('options.startingPage', '');
              },
            });
            return subMenuArray;
          })(),
        },
        {
          label: t('main.menu.options.submenu.visual-tweaks.label'),
          submenu: [
            optionItem(
              'main.menu.options.submenu.visual-tweaks.submenu.remove-upgrade-button',
              'options.removeUpgradeButton',
            ),
            {
              label: t(
                'main.menu.options.submenu.visual-tweaks.submenu.newer-player-bar.label',
              ),
              toolTip: t(
                'main.menu.options.submenu.visual-tweaks.submenu.newer-player-bar.tooltip',
              ),
              type: 'checkbox',
              checked: config.get('options.newerPlayerBar'),
              click(item: MenuItem) {
                config.setMenuOption('options.newerPlayerBar', item.checked);
                // The site picks its bar while the page loads
                win.webContents.reload();
              },
            },
            {
              label: t(
                'main.menu.options.submenu.visual-tweaks.submenu.custom-window-title.label',
              ),
              async click() {
                const output = await prompt(
                  {
                    title: t(
                      'main.menu.options.submenu.visual-tweaks.submenu.custom-window-title.label',
                    ),
                    label: t(
                      'main.menu.options.submenu.visual-tweaks.submenu.custom-window-title.prompt.label',
                    ),
                    value: config.get('options.customWindowTitle') || '',
                    type: 'input',
                    inputAttrs: {
                      type: 'text',
                      placeholder: t(
                        'main.menu.options.submenu.visual-tweaks.submenu.custom-window-title.prompt.placeholder',
                        {
                          applicationName: APPLICATION_NAME,
                        },
                      ),
                    },
                    width: 500,
                    ...promptOptions(),
                  },
                  win,
                );
                if (typeof output === 'string') {
                  config.setMenuOption('options.customWindowTitle', output);
                }
              },
            },
            {
              label: t(
                'main.menu.options.submenu.visual-tweaks.submenu.like-buttons.label',
              ),
              submenu: [
                {
                  label: t(
                    'main.menu.options.submenu.visual-tweaks.submenu.like-buttons.default',
                  ),
                  type: 'radio',
                  checked: !config.get('options.likeButtons'),
                  click() {
                    config.set('options.likeButtons', '');
                  },
                },
                {
                  label: t(
                    'main.menu.options.submenu.visual-tweaks.submenu.like-buttons.force-show',
                  ),
                  type: 'radio',
                  checked: config.get('options.likeButtons') === 'force',
                  click() {
                    config.set('options.likeButtons', 'force');
                  },
                },
                {
                  label: t(
                    'main.menu.options.submenu.visual-tweaks.submenu.like-buttons.hide',
                  ),
                  type: 'radio',
                  checked: config.get('options.likeButtons') === 'hide',
                  click() {
                    config.set('options.likeButtons', 'hide');
                  },
                },
                optionItem(
                  'main.menu.options.submenu.visual-tweaks.submenu.like-buttons.swap',
                  'options.swapLikeButtonsOrder',
                ),
              ],
            },
            {
              label: t(
                'main.menu.options.submenu.visual-tweaks.submenu.theme.label',
              ),
              submenu: [
                ...((config.get('options.themes')?.length ?? 0) === 0
                  ? [
                      {
                        label: t(
                          'main.menu.options.submenu.visual-tweaks.submenu.theme.submenu.no-theme',
                        ),
                      },
                    ]
                  : []),
                ...(config.get('options.themes')?.map((theme: string) => ({
                  type: 'normal' as const,
                  label: theme,
                  async click() {
                    const { response } = await dialog.showMessageBox(win, {
                      type: 'question',
                      defaultId: 1,
                      title: t(
                        'main.menu.options.submenu.visual-tweaks.submenu.theme.dialog.remove-theme',
                      ),
                      message: t(
                        'main.menu.options.submenu.visual-tweaks.submenu.theme.dialog.remove-theme-message',
                        { theme },
                      ),
                      buttons: [
                        t(
                          'main.menu.options.submenu.visual-tweaks.submenu.theme.dialog.button.cancel',
                        ),
                        t(
                          'main.menu.options.submenu.visual-tweaks.submenu.theme.dialog.button.remove',
                        ),
                      ],
                    });

                    if (response === 1) {
                      config.set(
                        'options.themes',
                        config
                          .get('options.themes')
                          ?.filter((t) => t !== theme) ?? [],
                      );
                      innerRefreshMenu();
                    }
                  },
                })) ?? []),
                { type: 'separator' },
                {
                  label: t(
                    'main.menu.options.submenu.visual-tweaks.submenu.theme.submenu.import-css-file',
                  ),
                  type: 'normal',
                  async click() {
                    const { filePaths } = await dialog.showOpenDialog({
                      filters: [{ name: 'CSS Files', extensions: ['css'] }],
                      properties: ['openFile', 'multiSelections'],
                    });
                    if (filePaths) {
                      config.set('options.themes', filePaths);
                      innerRefreshMenu();
                    }
                  },
                },
              ],
            },
          ],
        },
        {
          label: t('main.menu.options.submenu.single-instance-lock'),
          type: 'checkbox',
          checked: app.hasSingleInstanceLock(),
          // Opening a profile must focus its window, not start a second writer.
          enabled:
            !guest && (!app.hasSingleInstanceLock() || canReleaseProfileLock()),
          click(item: MenuItem) {
            if (guest) return;
            if (!item.checked && app.hasSingleInstanceLock()) {
              if (canReleaseProfileLock()) app.releaseSingleInstanceLock();
            } else if (item.checked && !app.hasSingleInstanceLock()) {
              app.requestSingleInstanceLock();
            }
            innerRefreshMenu();
          },
        },
        {
          label: t('main.menu.options.submenu.always-on-top'),
          type: 'checkbox',
          checked: config.get('options.alwaysOnTop'),
          click(item: MenuItem) {
            config.setMenuOption('options.alwaysOnTop', item.checked);
            win.setAlwaysOnTop(item.checked);
          },
        },
        ...((is.windows() || is.linux()
          ? [
              {
                label: t('main.menu.options.submenu.hide-menu.label'),
                type: 'checkbox',
                checked: config.get('options.hideMenu'),
                click(item) {
                  config.setMenuOption('options.hideMenu', item.checked);
                  if (item.checked && !config.get('options.hideMenuWarned')) {
                    dialog.showMessageBox(win, {
                      type: 'info',
                      title: t(
                        'main.menu.options.submenu.hide-menu.dialog.title',
                      ),
                      message: t(
                        'main.menu.options.submenu.hide-menu.dialog.message',
                      ),
                    });
                  }
                },
              },
            ]
          : []) satisfies Electron.MenuItemConstructorOptions[]),
        ...((primary && (is.windows() || is.macOS())
          ? // Only works on Win/Mac
            // https://www.electronjs.org/docs/api/app#appsetloginitemsettingssettings-macos-windows
            [
              optionItem(
                'main.menu.options.submenu.start-at-login',
                'options.startAtLogin',
              ),
            ]
          : []) satisfies Electron.MenuItemConstructorOptions[]),
        {
          label: t('main.menu.options.submenu.tray.label'),
          submenu: [
            {
              label: t('main.menu.options.submenu.tray.submenu.disabled'),
              type: 'radio',
              checked: !config.get('options.tray'),
              click() {
                config.setMenuOption('options.tray', false);
                config.setMenuOption('options.appVisible', true);
              },
            },
            {
              label: t(
                'main.menu.options.submenu.tray.submenu.enabled-and-show-app',
              ),
              type: 'radio',
              checked:
                config.get('options.tray') && config.get('options.appVisible'),
              click() {
                config.setMenuOption('options.tray', true);
                config.setMenuOption('options.appVisible', true);
              },
            },
            {
              label: t(
                'main.menu.options.submenu.tray.submenu.enabled-and-hide-app',
              ),
              type: 'radio',
              checked:
                config.get('options.tray') && !config.get('options.appVisible'),
              click() {
                config.setMenuOption('options.tray', true);
                config.setMenuOption('options.appVisible', false);
              },
            },
            { type: 'separator' },
            optionItem(
              'main.menu.options.submenu.tray.submenu.play-pause-on-click',
              'options.trayClickPlayPause',
            ),
          ],
        },
        {
          label: t('main.menu.options.submenu.language.label') + ' (Language)',
          submenu: [
            {
              label: t(
                'main.menu.options.submenu.language.submenu.to-help-translate',
              ),
              type: 'normal',
              click() {
                const url = 'https://bit.ly/48n5YF7';
                shell.openExternal(url);
              },
            } as Electron.MenuItemConstructorOptions,
          ].concat(
            Object.entries(languageNames)
              .map(([lang, label]): Electron.MenuItemConstructorOptions => ({
                label,
                type: 'checkbox',
                checked: (config.get('options.language') ?? 'en') === lang,
                click() {
                  config.setMenuOption('options.language', lang);
                  refreshMenu(win);
                  setLanguage(lang);
                  dialog.showMessageBox(win, {
                    title: t('main.menu.options.submenu.language.dialog.title'),
                    message: t(
                      'main.menu.options.submenu.language.dialog.message',
                    ),
                  });
                },
              }))
              .sort((a, b) => a.label!.localeCompare(b.label!)),
          ),
        },
        { type: 'separator' },
        {
          label: t('main.menu.options.submenu.advanced-options.label'),
          submenu: [
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.use-proxy.label',
              ),
              toolTip: t(
                'main.menu.options.submenu.advanced-options.submenu.use-proxy.tooltip',
              ),
              type: 'checkbox',
              enabled: hasProxy() && !config.get('options.tor'),
              checked: hasProxy() && !config.get('options.proxyOff'),
              async click({ checked }) {
                config.set('options.proxyOff', !checked);
                await applyProxy();
                await innerRefreshMenu();
                await reopen(win);
              },
            },
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.use-tor.label',
              ),
              toolTip: t(
                'main.menu.options.submenu.advanced-options.submenu.use-tor.tooltip',
              ),
              type: 'checkbox',
              checked: config.get('options.tor'),
              async click({ checked }) {
                if (checked && !findTor() && !(await chooseTor(win))) {
                  await innerRefreshMenu();
                  return;
                }
                config.set('options.tor', checked);
                await applyProxy();
                if (!checked) stopTor();
                await innerRefreshMenu();
                await reopen(win);
              },
            },
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.set-proxy.label',
              ),
              async click() {
                await setProxy(win);
              },
            },
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.proxy-exits.label',
              ),
              click() {
                openExitsEditor(win, innerRefreshMenu);
              },
            },
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.next-exit.label',
              ),
              toolTip: t(
                'main.menu.options.submenu.advanced-options.submenu.next-exit.tooltip',
              ),
              enabled:
                config.get('options.tor') || !config.get('options.proxyOff'),
              async click() {
                // The song's stream is tied to the exit's address: it starts again
                if (await nextExit('manual')) {
                  await reopen(win);
                } else {
                  await dialog.showMessageBox(win, {
                    message: t('main.dialog.proxy-exits.none'),
                  });
                }
              },
            },
            optionItem(
              'main.menu.options.submenu.advanced-options.submenu.override-user-agent',
              'options.overrideUserAgent',
            ),
            optionItem(
              'main.menu.options.submenu.advanced-options.submenu.disable-hardware-acceleration',
              'options.disableHardwareAcceleration',
            ),
            optionItem(
              'main.menu.options.submenu.advanced-options.submenu.restart-on-config-changes',
              'options.restartOnConfigChanges',
            ),
            optionItem(
              'main.menu.options.submenu.advanced-options.submenu.auto-reset-app-cache',
              'options.autoResetAppCache',
            ),
            { type: 'separator' },
            is.macOS()
              ? {
                  label: t(
                    'main.menu.options.submenu.advanced-options.submenu.toggle-dev-tools',
                  ),
                  // Cannot use "toggleDevTools" role in macOS
                  click() {
                    const { webContents } = win;
                    if (webContents.isDevToolsOpened()) {
                      webContents.closeDevTools();
                    } else {
                      webContents.openDevTools();
                    }
                  },
                }
              : {
                  label: t(
                    'main.menu.options.submenu.advanced-options.submenu.toggle-dev-tools',
                  ),
                  role: 'toggleDevTools',
                },
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.edit-config-json',
              ),
              click() {
                config.edit();
              },
            },
            {
              label: t(
                'main.menu.options.submenu.advanced-options.submenu.install-ytmpc',
              ),
              async click() {
                await installYtmpc(win);
              },
            },
          ],
        },
      ],
    },
    {
      label: t('main.menu.view.label'),
      submenu: [
        {
          label: t('main.menu.view.submenu.reload'),
          role: 'reload',
        },
        {
          label: t('main.menu.view.submenu.force-reload'),
          role: 'forceReload',
        },
        { type: 'separator' },
        {
          label: t('main.menu.view.submenu.zoom-in'),
          role: 'zoomIn',
          accelerator: 'CmdOrCtrl+=',
          visible: false,
        },
        {
          label: t('main.menu.view.submenu.zoom-in'),
          role: 'zoomIn',
          accelerator: 'CmdOrCtrl+Plus',
        },
        {
          label: t('main.menu.view.submenu.zoom-out'),
          role: 'zoomOut',
          accelerator: 'CmdOrCtrl+-',
        },
        {
          label: t('main.menu.view.submenu.zoom-out'),
          role: 'zoomOut',
          accelerator: 'CmdOrCtrl+Shift+-',
          visible: false,
        },
        {
          label: t('main.menu.view.submenu.reset-zoom'),
          role: 'resetZoom',
        },
        { type: 'separator' },
        {
          label: t('main.menu.view.submenu.toggle-fullscreen'),
          role: 'togglefullscreen',
        },
      ],
    },
    {
      label: t('main.menu.navigation.label'),
      submenu: [
        {
          label: t('main.menu.navigation.submenu.go-back'),
          accelerator: 'CmdOrCtrl+[',
          click() {
            if (navigationHistory.canGoBack()) {
              navigationHistory.goBack();
            }
          },
        },
        {
          label: t('main.menu.navigation.submenu.go-forward'),
          accelerator: 'CmdOrCtrl+]',
          click() {
            if (navigationHistory.canGoForward()) {
              navigationHistory.goForward();
            }
          },
        },
        {
          label: t('main.menu.navigation.submenu.copy-current-url'),
          click() {
            const currentURL = cleanLink(win.webContents.getURL());
            clipboard
              .writeText(currentURL)
              .catch((error: unknown) => console.error(error));
          },
        },
        {
          label: t('main.menu.navigation.submenu.restart'),
          click: restart,
        },
        {
          label: t('main.menu.navigation.submenu.cookies'),
          click() {
            openCookieEditor(win);
          },
        },
        guest
          ? {
              label: t('main.menu.navigation.submenu.guest.back'),
              toolTip: t('main.menu.navigation.submenu.guest.back-tooltip'),
              click() {
                relaunch(
                  accountArgs(
                    process.argv.slice(1),
                    app.commandLine.getSwitchValue(GUEST_SWITCH),
                  ),
                );
              },
            }
          : {
              label: t('main.menu.navigation.submenu.guest.use', {
                applicationName: APPLICATION_NAME,
              }),
              toolTip: t('main.menu.navigation.submenu.guest.use-tooltip'),
              click() {
                const accountDir = app.getPath('userData');
                const guestDir = createGuestProfile(
                  app.getPath('temp'),
                  accountDir,
                );
                relaunch(
                  guestArgs(process.argv.slice(1), guestDir, accountDir),
                );
              },
            },
        {
          label: t('main.menu.navigation.submenu.quit'),
          role: 'quit',
        },
      ],
    },
    {
      label: t('main.menu.about'),
      submenu: [{ role: 'about' }],
    },
  ];
};
export const setApplicationMenu = async (win: Electron.BrowserWindow) => {
  const menuTemplate: MenuTemplate = [...(await mainMenuTemplate(win))];
  if (process.platform === 'darwin') {
    const { name } = app;
    menuTemplate.unshift({
      label: name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        settingsItem(win),
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'selectAll' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { type: 'separator' },
        { role: 'minimize' },
        { role: 'close' },
        { role: 'quit' },
      ],
    });
  }

  const menu = Menu.buildFromTemplate(menuTemplate);
  Menu.setApplicationMenu(menu);
};

// Tor Browser on Linux can lie in any folder
async function chooseTor(win: BrowserWindow) {
  const { response } = await dialog.showMessageBox(win, {
    message: t('main.dialog.tor.missing'),
    detail: t('main.dialog.tor.missing-detail'),
    buttons: [t('main.dialog.tor.choose'), t('main.dialog.tor.cancel')],
    cancelId: 1,
  });
  if (response !== 0) return false;
  const { filePaths } = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
  });
  if (!filePaths.length) return false;
  if (!isTor(filePaths[0])) {
    await dialog.showMessageBox(win, { message: t('main.dialog.tor.not-tor') });
    return false;
  }
  config.set('options.torPath', filePaths[0]);
  return true;
}

async function setProxy(win: BrowserWindow) {
  const output = await prompt(
    {
      title: t(
        'main.menu.options.submenu.advanced-options.submenu.set-proxy.prompt.title',
      ),
      label: t(
        'main.menu.options.submenu.advanced-options.submenu.set-proxy.prompt.label',
      ),
      value: config.get('options.proxy'),
      type: 'input',
      inputAttrs: {
        type: 'url',
        placeholder: t(
          'main.menu.options.submenu.advanced-options.submenu.set-proxy.prompt.placeholder',
        ),
      },
      width: 450,
      ...promptOptions(),
    },
    win,
  );

  // null: the box was canceled
  if (typeof output !== 'string') return;
  if (output) config.set('options.proxyOff', false);
  config.setMenuOption('options.proxy', output);
  await applyProxy();
  await refreshMenu(win);
  await reopen(win);
}
