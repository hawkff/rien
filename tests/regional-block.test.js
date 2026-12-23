import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');
const site = 'https://music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com';
const song = `${site}/watch?v=example&list=playlist`;
const message = 'Music no está disponible en tu zona';
const blocked = `<title>${message}</title><div class="content">
  <img class="logo" src="/img/on_platform_logo_dark.svg" alt="">
  <div class="message">${message}</div></div>`;

for (const allBlocked of [false, true]) {
  test(`A regional block ${allBlocked ? 'stops after one pass' : 'retries the song on the next enabled exit'}`, async () => {
    const profile = test.info().outputPath('profile');
    mkdirSync(profile, { recursive: true });
    writeFileSync(
      path.join(profile, 'config.json'),
      JSON.stringify({
        url: 'about:blank',
        options: {
          resumeOnStart: true,
          proxyExits: [
            'socks5://127.0.0.1:10001',
            '#socks5://127.0.0.1:10002',
            'socks5://127.0.0.1:10003',
          ],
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
      const rules = [];
      await page.route(`${site}/**`, async (route) => {
        if (!route.request().isNavigationRequest()) return route.abort();
        rules.push(
          await app.evaluate(
            ({ session }, url) => session.defaultSession.resolveProxy(url),
            song,
          ),
        );
        const body =
          allBlocked || rules.length === 1
            ? blocked
            : '<title>Playing</title><ytmusic-app></ytmusic-app>';
        await route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: `<html data-attempt="${rules.length}">${body}</html>`,
        });
      });
      await page.goto(song, { waitUntil: 'commit' });
      await expect(page.locator('html')).toHaveAttribute('data-attempt', '2');
      await expect(page).toHaveTitle(allBlocked ? message : 'Playing');
      // Another refusal can't send the window back to the first exit.
      if (allBlocked) {
        expect(
          await page.evaluate(() =>
            window.ipcRenderer.invoke('peard:next-exit', 'region'),
          ),
        ).toBe(false);
      }
      expect(page.url()).toBe(song);
      // Two exits, each behind its relay, in the other order the second time
      expect(rules).toHaveLength(2);
      const [first, second] = rules[0].split(';');
      expect(second).toMatch(/^SOCKS5 127\.0\.0\.1:\d+$/);
      expect(rules[1]).toBe(`${second};${first}`);
      expect(
        await page.evaluate(() => window.mainConfig.get('options.proxyExit')),
      ).toBe(1);
    } finally {
      await app.close();
    }
  });
}
