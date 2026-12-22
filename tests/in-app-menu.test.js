import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { test, expect, _electron as electron } from '@playwright/test';

const appPath = path.resolve(import.meta.dirname, '..');

test('A click on a title of the in-app menu opens its panel below it', async () => {
  const profile = test.info().outputPath('profile');
  mkdirSync(profile, { recursive: true });
  writeFileSync(
    path.join(profile, 'config.json'),
    JSON.stringify({
      options: { language: 'en' },
      plugins: { 'in-app-menu': { enabled: true } },
    }),
  );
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
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1200, height: 800 });
    await window.goto(
      'https://music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com/',
    );
    const title = window
      .locator('nav[data-ytmd-main-panel] li')
      .filter({ hasText: /^Options$/ });
    await title.click({ timeout: 30_000 });
    const panel = window.locator('[data-ytmd-sub-panel]').first();
    await expect(panel).toBeVisible();
    await expect(panel.locator('li').first()).toBeVisible();
    const [at, under] = [await panel.boundingBox(), await title.boundingBox()];
    expect(at.y).toBeGreaterThanOrEqual(under.y + under.height - 1);
    expect(Math.abs(at.x - under.x)).toBeLessThan(40);
  } finally {
    await app.close();
  }
});
