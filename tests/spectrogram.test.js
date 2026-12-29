import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');

test('Spectrogram scrolls frequency bands and releases the analyser when idle', async () => {
  const profile = test.info().outputPath('profile');
  mkdirSync(profile, { recursive: true });
  const fixture = path.join(profile, 'player.html');
  writeFileSync(
    fixture,
    `<div id="player" style="position:relative;width:64px;height:32px">
       <div id="movie_player"><video hidden></video></div>
     </div>
     <script>
       Object.assign(document.querySelector('#movie_player'), {
         getVideoData: () => ({ video_id: 'one' }),
         getPlayerResponse: () => ({}),
         getCurrentTime: () => 0,
         getPlayerState: () => 2,
       });
       document.querySelector('video').captureStream = () => {
         throw new Error('Unexpected capture');
       };
     </script>`,
  );
  writeFileSync(
    path.join(profile, 'config.json'),
    JSON.stringify({ url: pathToFileURL(fixture).href }),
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
    await page.waitForURL(pathToFileURL(fixture).href);
    await page.evaluate(() =>
      window.ipcRenderer.invoke('peard:set-config', 'visualizer', {
        enabled: true,
        type: 'spectrogram',
      }),
    );
    const canvas = page.locator('#visualizer');
    await expect(canvas).toHaveJSProperty('height', 32);
    await page.evaluate(() => {
      // Alternate a strong bass peak with a quieter treble peak. No media file.
      window.reads = 0;
      window.active = new Set();
      AnalyserNode.prototype.getByteFrequencyData = (bins) => {
        bins.fill(0);
        if (++window.reads % 2) bins[0] = 255;
        else bins[bins.length - 1] = 100;
      };
      AnalyserNode.prototype.connect = function (...args) {
        window.active.add(this);
        return AudioNode.prototype.connect.apply(this, args);
      };
      AnalyserNode.prototype.disconnect = function (...args) {
        window.active.delete(this);
        return AudioNode.prototype.disconnect.apply(this, args);
      };
    });
    const playing = (value) =>
      page.locator('video').evaluate((video, value) => {
        Object.defineProperty(video, 'paused', {
          configurable: true,
          value: !value,
        });
        video.dispatchEvent(new Event(value ? 'playing' : 'pause'));
      }, value);
    const active = () => page.evaluate(() => window.active.size);
    const reads = () => page.evaluate(() => window.reads);
    await playing(true);
    await expect.poll(reads).toBeGreaterThan(1);
    await playing(false);
    expect(await active()).toBe(0);
    const peaks = await canvas.evaluate((canvas) => {
      const ctx = canvas.getContext('2d');
      const pixel = (x, y) =>
        [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
      const bass = canvas.width - (window.reads % 2 ? 1 : 2);
      const treble = canvas.width - (window.reads % 2 ? 2 : 1);
      return [
        pixel(bass, canvas.height - 1),
        pixel(treble, 0),
        pixel(bass, 0),
        pixel(treble, canvas.height - 1),
      ];
    });
    expect(peaks).toEqual([
      [255, 255, 0],
      [104, 0, 200],
      [0, 0, 0],
      [0, 0, 0],
    ]);

    const enable = (enabled) =>
      page.evaluate(
        (enabled) =>
          window.ipcRenderer.invoke('peard:set-config', 'visualizer', {
            enabled,
          }),
        enabled,
      );
    await enable(false);
    await expect(canvas).toHaveCount(0);
    // The track loads while Visualizer is off.
    await page.locator('video').evaluate((video) => {
      video.dispatchEvent(new Event('loadstart'));
      video.dispatchEvent(new Event('canplaythrough'));
    });
    await enable(true);
    await expect(canvas).toHaveCount(1);
    const switchTo = (type) =>
      page.evaluate((type) => {
        document.querySelector('video').captureStream = () => new MediaStream();
        return window.ipcRenderer.invoke('peard:set-config', 'visualizer', {
          type,
        });
      }, type);
    await switchTo('wave');
    await expect(canvas).toHaveCount(1);
    await switchTo('spectrogram');

    const player = page.locator('#player');
    await player.evaluate((el) => (el.style.height = '48px'));
    await expect(canvas).toHaveJSProperty('height', 48);
    await playing(true);
    await expect.poll(active).toBe(1);
    await player.evaluate((el) => (el.hidden = true));
    await expect.poll(active).toBe(0);
    await player.evaluate((el) => (el.hidden = false));
    await expect.poll(active).toBe(1);
    await page.locator('video').evaluate((video) => {
      video.dispatchEvent(new Event('loadstart'));
      video.dispatchEvent(new Event('canplaythrough'));
      video.dispatchEvent(new Event('playing'));
    });
    await expect.poll(active).toBe(1);
    await expect(canvas).toHaveCount(1);

    await enable(false);
    await expect(canvas).toHaveCount(0);
    expect(await active()).toBe(0);
    await enable(true);
    await expect(canvas).toHaveCount(1);
    await expect.poll(active).toBe(1);

    // Reuse the current track's audio when switching back to a legacy mode.
    await switchTo('wave');
    await expect.poll(active).toBe(0);
    await expect(canvas).toHaveCount(1);
  } finally {
    await app.close();
  }
});
