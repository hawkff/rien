import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');

const song = (videoId) => ({
  videoDetails: {
    videoId,
    title: `Song ${videoId}`,
    author: 'Test Artist',
    lengthSeconds: '200',
    viewCount: '1',
    musicVideoType: 'MUSIC_VIDEO_TYPE_ATV',
    thumbnail: {
      thumbnails: [{ url: `https://covers.invalid/${videoId}.jpg?size=1` }],
    },
  },
});

test('The song info moves to the new song when its cover fails to load', async () => {
  const profile = test.info().outputPath('profile');
  const app = await electron.launch({
    cwd: appPath,
    args: [
      appPath,
      `--user-data-dir=${profile}`,
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
    ],
  });
  try {
    await app.firstWindow();
    // covers.invalid never resolves, so every cover request fails
    const seen = await app.evaluate(
      async ({ BrowserWindow, ipcMain }, songs) => {
        const [win] = BrowserWindow.getAllWindows();
        const titles = [];
        const send = win.webContents.send.bind(win.webContents);
        win.webContents.send = (channel, ...args) => {
          if (channel === 'peard:update-song-info') titles.push(args[0].title);
          return send(channel, ...args);
        };
        for (const data of songs) {
          ipcMain.emit('peard:video-src-changed', {}, data);
        }
        for (let i = 0; i < 100 && titles.length < songs.length; i++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return titles;
      },
      [song('one'), song('two')],
    );
    expect(seen).toEqual(['Song one', 'Song two']);
  } finally {
    await app.close();
  }
});
