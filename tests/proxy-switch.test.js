import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');
const site = 'music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com';

// An HTTP proxy that takes every connection and says nothing, or refuses
const proxy = async (silent) => {
  const asked = [];
  const sockets = new Set();
  const server = createServer();
  server.on('connect', (request, socket) => {
    asked.push(request.url);
    sockets.add(socket);
    socket.on('error', () => {});
    if (!silent) socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    asked,
    address: `http://127.0.0.1:${server.address().port}`,
    close: () => {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
};

const launch = (options) => {
  const profile = test.info().outputPath('profile');
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    path.join(profile, 'config.json'),
    JSON.stringify({ options: { language: 'en', ...options } }),
  );
  return electron.launch({
    cwd: appPath,
    args: [
      appPath,
      `--user-data-dir=${profile}`,
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
    ],
  });
};
const option = (app, key) =>
  app.evaluate(
    async ({ app: electronApp }, name) => {
      const { readFileSync } = process.getBuiltinModule('node:fs');
      const file = `${electronApp.getPath('userData')}/config.json`;
      return JSON.parse(readFileSync(file, 'utf8')).options[name];
    },
    key,
  );

test('A page that gets no answer through an exit moves on to the next ones', async () => {
  test.setTimeout(60_000);
  const exits = [await proxy(true), await proxy(true), await proxy(false)];
  const app = await launch({ proxyExits: exits.map((e) => e.address) });
  try {
    await app.firstWindow();
    await expect
      .poll(() => exits[2].asked.some((url) => url.startsWith(site)), {
        timeout: 40_000,
      })
      .toBe(true);
    expect(await option(app, 'proxyExit')).toBe(2);
    expect(exits[1].asked.some((url) => url.startsWith(site))).toBe(true);
  } finally {
    await app.close();
    for (const exit of exits) exit.close();
  }
});

test('One proxy that never answers leads to the error page', async () => {
  test.setTimeout(60_000);
  const only = await proxy(true);
  const app = await launch({ proxy: only.address });
  try {
    const window = await app.firstWindow();
    await expect(window).toHaveTitle('Cannot load the page', {
      timeout: 45_000,
    });
  } finally {
    await app.close();
    only.close();
  }
});

test('Use proxy turns the exits off and on, and keeps them', async () => {
  const exit = await proxy(false);
  const app = await launch({ proxyExits: [exit.address] });
  try {
    await app.firstWindow();
    const click = () =>
      app.evaluate(({ Menu }) => {
        const find = (menu, label) => {
          for (const item of menu.items) {
            if (item.label === label) return item;
            const found = item.submenu && find(item.submenu, label);
            if (found) return found;
          }
        };
        const menu = Menu.getApplicationMenu();
        const item = find(menu, 'Use proxy');
        const { enabled, checked } = item;
        const next = find(menu, 'Use the next exit').enabled;
        item.click();
        return { enabled, checked, next };
      });
    const route = () =>
      app.evaluate(
        ({ session }, url) => session.defaultSession.resolveProxy(url),
        `https://${site}`,
      );
    const through = `PROXY ${exit.address.slice('http://'.length)}`;

    await expect.poll(click).toEqual({
      enabled: true,
      checked: true,
      next: true,
    });
    await expect.poll(route).toBe('DIRECT');
    expect(await option(app, 'proxyOff')).toBe(true);
    expect(await option(app, 'proxyExits')).toEqual([exit.address]);

    // The menu is built again after a click
    await expect
      .poll(() =>
        app.evaluate(({ Menu }) =>
          JSON.stringify(
            Menu.getApplicationMenu().items.map(({ submenu }) =>
              submenu?.items.map((item) =>
                item.submenu?.items
                  .filter(({ label }) => label === 'Use proxy')
                  .map(({ checked }) => checked),
              ),
            ),
          ).includes('false'),
        ),
      )
      .toBe(true);
    expect(await click()).toEqual({
      enabled: true,
      checked: false,
      next: false,
    });
    await expect.poll(route).toBe(through);
    expect(await option(app, 'proxyOff')).toBe(false);
    // A development run opens DevTools after the first page. A quit in that very
    // moment never ends.
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened(),
        ),
      )
      .toBe(true);
  } finally {
    await app.close();
    exit.close();
  }
});
