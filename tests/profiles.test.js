import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');
const music = 'music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com';

const openManager = async (app) => {
  await app.evaluate(({ Menu }) => {
    const options = Menu.getApplicationMenu().items.find(
      (item) => item.label === 'Options',
    );
    options.submenu.items.find((item) => item.label === 'Profiles…').click();
  });
  const manager = () =>
    app
      .windows()
      .find((page) => page.url().endsWith('/settings/profiles.html'));
  await expect.poll(() => !!manager()).toBe(true);
  const window = manager();
  await expect(window.locator('#new')).toBeVisible();
  return window;
};

test('Profiles opens an isolated window through its own proxy from the first request', async () => {
  test.setTimeout(60_000);
  const proxy = createServer();
  const requests = [];
  proxy.on('connect', (req, socket) => {
    requests.push(req.url);
    socket.on('error', () => {});
    socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  const port = proxy.address().port;
  const profile = test.info().outputPath('primary');
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    path.join(profile, 'config.json'),
    JSON.stringify({
      url: 'about:blank',
      options: {
        language: 'en',
        proxy: 'http://127.0.0.1:10011',
        customWindowTitle: '',
      },
    }),
  );
  const main = await electron.launch({
    cwd: appPath,
    args: [
      appPath,
      '--user-data-dir=' + profile,
      '--no-sandbox',
      '--disable-gpu',
    ],
  });
  let other;
  try {
    const first = await main.firstWindow();
    const title = () =>
      main.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((win) => !win.getParentWindow())
          .getTitle(),
      );
    await first.evaluate(() => {
      document.title = 'Playing';
    });
    await expect.poll(title).toBe('Playing');
    // Hand the first launch to Playwright so the test can inspect and close it.
    await main.evaluate(({ session }) => {
      const cp = process.getBuiltinModule('node:child_process');
      const spawn = cp.spawn;
      cp.spawn = (executable, args, options) => {
        if (!args?.includes('--rien-open-profile'))
          return spawn(executable, args, options);
        cp.spawn = spawn;
        process.getBuiltinModule('node:module').syncBuiltinESMExports();
        globalThis.launchProfile = { executablePath: executable, args };
        const child = new (process.getBuiltinModule(
          'node:events',
        ).EventEmitter)();
        child.unref = () => {};
        queueMicrotask(() => child.emit('spawn'));
        return child;
      };
      process.getBuiltinModule('node:module').syncBuiltinESMExports();
      return session.defaultSession.cookies.set({
        url: 'https://example.invalid/',
        name: 'sample',
        value: 'primary',
      });
    });
    const window = await openManager(main);
    await expect
      .poll(() =>
        main.evaluate(({ Menu }) => {
          const options = Menu.getApplicationMenu().items.find(
            (item) => item.label === 'Options',
          );
          return options.submenu.items.find(
            (item) => item.label === 'Single Instance Lock',
          ).enabled;
        }),
      )
      .toBe(false);
    await window.locator('[name=rename]').click();
    await window.locator('#name').fill('Personal');
    await window.locator('#save').click();
    await expect(window.locator('#list')).toContainText('Personal');
    await expect.poll(title).toBe('Personal — Playing');
    await expect(window.locator('#list')).toContainText('Custom proxy');
    await expect(window.locator('#list')).not.toContainText('127.0.0.1');
    await window.locator('#new').click();
    await window.locator('#name').fill('Studio');
    await window.locator('#proxy').fill('bad proxy');
    await window.locator('#save').click();
    await expect(window.locator('#status')).toContainText('proxy');
    await window.locator('#proxy').fill('http://127.0.0.1:' + port);
    await window.locator('#save').click();
    await expect.poll(() => window.isClosed()).toBe(true);
    const launch = await main.evaluate(() => globalThis.launchProfile);
    expect(launch.args.join(' ')).not.toContain('127.0.0.1');
    other = await electron.launch({ cwd: appPath, ...launch });
    const second = await other.firstWindow();
    await expect
      .poll(() => requests.some((url) => url.startsWith(music + ':')))
      .toBe(true);
    const state = (app) =>
      app.evaluate(async ({ app, session }) => ({
        locked: app.hasSingleInstanceLock(),
        route: await session.defaultSession.resolveProxy(
          'https://example.invalid/',
        ),
        cookies: (
          await session.defaultSession.cookies.get({ name: 'sample' })
        ).map((c) => c.value),
      }));
    expect(await state(other)).toEqual({
      locked: true,
      route: 'PROXY 127.0.0.1:' + port,
      cookies: [],
    });
    expect(await state(main)).toEqual({
      locked: true,
      route: 'PROXY 127.0.0.1:10011',
      cookies: ['primary'],
    });
    await expect
      .poll(() =>
        other.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].getTitle(),
        ),
      )
      .toContain('Studio');
    const manager = await openManager(other);
    await expect(manager.locator('#list')).toContainText('Personal');
    await expect(
      manager.locator('#list li').filter({ hasText: 'Studio' }),
    ).toContainText('In this window');
    await expect(
      second.evaluate(() => window.ipcRenderer.invoke('peard:profiles-load')),
    ).rejects.toThrow('Not the profiles window');
    const primary = await openManager(main);
    const rename = (page, name) =>
      page.evaluate((value) => window.profiles.rename(value), name);
    const results = await Promise.all([
      rename(primary, 'Same'),
      rename(manager, 'same'),
    ]);
    expect(results.sort()).toEqual(['duplicate', null]);
    expect(await rename(primary, 'Personal')).toBeNull();
    expect(await rename(manager, 'Studio')).toBeNull();
    await primary.close();
    await manager.close();
    await other.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].hide(),
    );
    const again = await openManager(main);
    // A failure to launch shouldn't hide a profile that was already saved.
    await main.evaluate(() => {
      const cp = process.getBuiltinModule('node:child_process');
      const spawn = cp.spawn;
      cp.spawn = (exe, args, options) => {
        if (!args?.includes('--rien-open-profile'))
          return spawn(exe, args, options);
        cp.spawn = spawn;
        process.getBuiltinModule('node:module').syncBuiltinESMExports();
        throw new Error('No executable');
      };
      process.getBuiltinModule('node:module').syncBuiltinESMExports();
    });
    await again.locator('#new').click();
    await again.locator('#name').fill('Offline');
    await again.locator('#save').click();
    await expect(again.locator('#status')).toContainText('Profile saved');
    await expect(
      again.getByRole('button', { name: 'Open: Offline' }),
    ).toBeVisible();
    await again.getByRole('button', { name: 'Open: Studio' }).click();
    await expect
      .poll(() =>
        other.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].isVisible(),
        ),
      )
      .toBe(true);
  } finally {
    await other?.close();
    await main.close();
    proxy.close();
  }
});
