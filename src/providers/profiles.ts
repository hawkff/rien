import { spawn } from 'node:child_process';
import { join } from 'node:path';

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
} from 'electron';

import { t } from '@/i18n';
import { GUEST_SWITCH } from '@/utils/guest-profile';
import {
  openProfileSwitch,
  profileName,
  profilesAt,
  usesProfiles,
} from '@/utils/profiles';

import { isHeadless } from './headless';

let manager: BrowserWindow | undefined;
const directory = app.getPath('userData');
let label = profileName(directory);
export const profileTitle = (title: string) =>
  label ? [label, title].filter(Boolean).join(' — ') : title;
export const canReleaseProfileLock = () =>
  !manager &&
  !app.commandLine.hasSwitch(GUEST_SWITCH) &&
  !usesProfiles(directory);

const launch = async (dir: string) => {
  // Start with a fresh command line, never the first account's proxy switches,
  // URLs, debugging ports or guest flag.
  const executable =
    (app.isPackaged &&
      (process.env.APPIMAGE || process.env.PORTABLE_EXECUTABLE_FILE)) ||
    process.execPath;
  const args = [
    ...(process.defaultApp ? [app.getAppPath()] : []),
    ...(app.commandLine.hasSwitch('no-sandbox') ? ['--no-sandbox'] : []),
    `--user-data-dir=${dir}`,
    `--${openProfileSwitch}`,
  ];
  const child = spawn(executable, args, { detached: true, stdio: 'ignore' });
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('spawn', resolve);
  });
  child.once('exit', (code) => {
    if (code && BrowserWindow.getAllWindows().length)
      dialog.showErrorBox(
        t('main.dialog.profiles.title'),
        t('main.dialog.profiles.unavailable'),
      );
  });
  child.unref();
};

export const allowProfiles = () =>
  !app.commandLine.hasSwitch(GUEST_SWITCH) && !isHeadless();

export const openProfiles = (
  parent: BrowserWindow,
  refreshMenu: () => void,
) => {
  if (!allowProfiles() || !app.hasSingleInstanceLock()) return;
  if (manager && !manager.isDestroyed()) {
    manager.focus();
    return;
  }
  const folder = join(import.meta.dirname, '..', 'settings');
  manager = new BrowserWindow({
    parent,
    title: t('main.dialog.profiles.title'),
    width: 560,
    height: 400,
    minWidth: 420,
    minHeight: 360,
    show: false,
    backgroundColor: '#0f0f0f',
    webPreferences: {
      preload: join(folder, 'profiles.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  const window = manager;
  window.removeMenu();
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    manager = undefined;
    if (!parent.isDestroyed()) refreshMenu();
  });
  refreshMenu();
  window.loadFile(join(folder, 'profiles.html'));
};

export const setupProfiles = (updateTitle: () => void) => {
  // The music page can send the same IPC messages. Only trust this window.
  const guard = (event: IpcMainInvokeEvent) => {
    if (
      !manager ||
      manager.isDestroyed() ||
      !app.hasSingleInstanceLock() ||
      event.sender !== manager.webContents ||
      event.senderFrame !== manager.webContents.mainFrame
    ) {
      throw new Error('Not the profiles window');
    }
    return profilesAt(directory, t('main.dialog.profiles.default'));
  };
  ipcMain.handle('peard:profiles-load', async (event) => {
    const store = guard(event);
    return {
      profiles: await store.listWithRoutes(),
      text: t('main.dialog.profiles', { returnObjects: true }),
    };
  });
  ipcMain.handle('peard:profiles-rename', (event, name: unknown) => {
    const store = guard(event);
    try {
      const error = store.rename(name);
      if (!error) {
        label = profileName(directory);
        updateTitle();
      }
      return error;
    } catch {
      return 'failed';
    }
  });
  const open = async (store: ReturnType<typeof profilesAt>, id: unknown) => {
    try {
      const dir = store.target(id);
      if (!dir) return 'unavailable';
      await launch(dir);
      return null;
    } catch {
      return 'unavailable';
    }
  };
  ipcMain.handle('peard:profiles-open', (event, id: unknown) =>
    open(guard(event), id),
  );
  ipcMain.handle(
    'peard:profiles-create',
    (event, name: unknown, proxy: unknown) => {
      const store = guard(event);
      try {
        const result = store.create(name, proxy);
        if ('error' in result) return result.error;
        return open(store, result.id);
      } catch {
        return 'failed';
      }
    },
  );
};
