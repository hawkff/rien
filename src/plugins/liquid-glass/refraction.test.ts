import { test, expect } from '@playwright/test';

import { displacement } from './refraction';

test('glass bends at its rim, inward on every side, and is flat inside', () => {
  const [width, height] = [120, 60];
  const pixels = displacement(width, height, 20, 12);
  const at = (x: number, y: number) => {
    const start = (y * width + x) * 4;
    return [pixels[start] - 128, pixels[start + 1] - 128];
  };
  expect(at(60, 30)).toEqual([0, 0]);
  expect(at(0, 30)[0]).toBeGreaterThan(80);
  expect(at(119, 30)[0]).toBeLessThan(-80);
  expect(at(60, 0)[1]).toBeGreaterThan(80);
  expect(at(60, 59)[1]).toBeLessThan(-80);
  // A corner bends both ways
  const [x, y] = at(7, 7);
  expect(Math.min(x, y)).toBeGreaterThan(20);
});
