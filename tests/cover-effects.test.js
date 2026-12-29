import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');
const site = 'https://music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com';

test('Vinyl starts in the bar only and Hide Cover stops the large cover effects', async () => {
  const profile = test.info().outputPath('profile');
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    path.join(profile, 'config.json'),
    JSON.stringify({
      url: 'about:blank',
      plugins: {
        'animated-covers': { enabled: true },
        'spinning-vinyl': { enabled: true },
        'custom-look': { enabled: true, bar: 'site' },
      },
    }),
  );
  const app = await electron.launch({
    cwd: appPath,
    args: [
      appPath,
      `--user-data-dir=${profile}`,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });
  try {
    const page = await app.firstWindow();
    await page.route(`${site}/**`, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<ytmusic-app-layout player-page-open>
        <ytmusic-player-page>
          <div class="background-gradient" style="background:linear-gradient(red,black)"></div>
          <ytmusic-player>
            <div class="ytmusic-player" id="song-image"><img></div>
            <div id="movie_player"><video></video></div>
          </ytmusic-player>
        </ytmusic-player-page>
        <ytmusic-miniplayer><div class="ytmusicTrackInfoThumbnailWrapper"></div></ytmusic-miniplayer>
        <ytmusic-player-bar><div class="thumbnail-image-wrapper"></div></ytmusic-player-bar>
      </ytmusic-app-layout>
      <script>
        Object.assign(document.querySelector('#movie_player'), {
          getVideoData: () => ({ video_id: 'one' }),
          getPlayerResponse: () => ({}),
          getCurrentTime: () => 0,
          getPlayerState: () => 2,
        });
      </script>`,
      }),
    );
    await page.goto(`${site}/`);
    const config = (id, value) =>
      page.evaluate(
        ([id, value]) =>
          window.ipcRenderer.invoke('peard:set-config', id, value),
        [id, value],
      );
    const cover = page.locator('#song-image');
    const bar = page.locator('.ytmusicTrackInfoThumbnailWrapper');
    await expect(bar).toHaveCSS('animation-name', 'rien-vinyl');
    await page.locator('#movie_player video').evaluate((player) => {
      Object.defineProperty(player, 'paused', { value: false });
      player.dispatchEvent(new Event('play'));
    });
    await expect(bar).toHaveCSS('animation-play-state', 'running');
    await expect(page.locator('.thumbnail-image-wrapper')).toHaveCSS(
      'border-radius',
      '50%',
    );
    await expect(cover).toHaveCSS('animation-name', 'none');
    await expect(cover).not.toHaveCSS('border-radius', '50%');
    await config('spinning-vinyl', { page: true });
    await expect(cover).toHaveCSS('animation-name', 'rien-vinyl');

    // Both providers use the same video element. Give it a second of silent
    // 8 kHz PCM in a WAV container so play and pause work without a network.
    await app.evaluate(({ ipcMain, BrowserWindow }) => {
      const wav = Buffer.alloc(8044, 128);
      wav.write(
        '52494646641f000057415645666d74201000000001000100401f0000401f00000100080064617461401f0000',
        'hex',
      );
      ipcMain.removeHandler('animated-covers:find');
      ipcMain.handle(
        'animated-covers:find',
        () => `data:audio/wav;base64,${wav.toString('base64')}`,
      );
      BrowserWindow.getAllWindows()[0].webContents.send(
        'peard:update-song-info',
        { videoId: 'one' },
      );
    });
    const moving = cover.locator('.rien-animated-cover.ready video');
    await expect(moving).toHaveJSProperty('paused', false);
    const backdrop = () =>
      page
        .locator('ytmusic-player-page')
        .evaluate((element) => getComputedStyle(element, '::before').content);
    await expect.poll(backdrop).not.toBe('none');
    for (const mode of ['black', 'hidden']) {
      await config('hide-cover', { enabled: true, mode });
      await expect(page.locator('body')).toHaveAttribute('hide-cover', mode);
      await expect(cover.locator('img')).toHaveCSS('visibility', 'hidden');
      await expect(moving).toHaveCSS('visibility', 'hidden');
      await expect(moving).toHaveJSProperty('paused', true);
      await expect(cover).toHaveCSS('animation-name', 'none');
      await expect.poll(backdrop).toBe('none');
      await expect(page.locator('.background-gradient')).toHaveCSS(
        'background-image',
        'none',
      );
      await expect(bar).toHaveCSS('animation-name', 'rien-vinyl');
    }
    // The site can leave the artwork visible in Video mode. Only Song mode
    // should pause it while Hide Cover is on.
    const mode = (value) =>
      page.locator('ytmusic-player').evaluate((player, value) => {
        player.setAttribute('playback-mode', value);
      }, value);
    await mode('OMV_PREFERRED');
    await expect(moving).toHaveCSS('visibility', 'visible');
    await expect(moving).toHaveJSProperty('paused', false);
    await mode('ATV_PREFERRED');
    await expect(moving).toHaveJSProperty('paused', true);
    await config('hide-cover', { enabled: false });
    await expect(moving).toHaveCSS('visibility', 'visible');
    await expect(moving).toHaveJSProperty('paused', false);
    await expect(cover).toHaveCSS('animation-name', 'rien-vinyl');
    await config('spinning-vinyl', { page: false });
    await expect(cover).toHaveCSS('animation-name', 'none');
    await expect(cover).not.toHaveCSS('border-radius', '50%');
    await expect(bar).toHaveCSS('animation-play-state', 'running');
  } finally {
    await app.close();
  }
});
