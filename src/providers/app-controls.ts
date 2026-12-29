import path from 'node:path';

import { app, BrowserWindow, ipcMain } from 'electron';

import * as config from '@/config';
import { profileRestartArgs } from '@/utils/profiles';

export const restart = () => relaunch();

export const setupAppControls = () => {
  ipcMain.on('peard:restart', restart);
  ipcMain.handle('peard:get-downloads-folder', () => app.getPath('downloads'));
  ipcMain.on('peard:reload', () =>
    BrowserWindow.getFocusedWindow()?.webContents.loadURL(config.get('url')),
  );
  ipcMain.handle('peard:get-path', (_, ...args: string[]) =>
    path.join(...args),
  );
};

export function relaunch(args?: string[]) {
  app.relaunch({
    execPath: process.env.PORTABLE_EXECUTABLE_FILE,
    args: profileRestartArgs(args),
  });
  // ExecPath will be undefined if not running portable app, resulting in default behavior
  app.quit();
}
