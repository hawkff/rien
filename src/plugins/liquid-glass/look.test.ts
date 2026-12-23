import { test, expect } from '@playwright/test';

import { defaultGlass, glassStyles, glassVariables } from './look';

test('the look becomes variables, in the color that was chosen', () => {
  const of = (change: Partial<typeof defaultGlass>) =>
    glassVariables({ ...defaultGlass, ...change }, '1, 2, 3');
  expect(of({})['--rien-glass-tint']).toBe('24, 24, 28');
  expect(of({ tint: 'album' })['--rien-glass-tint']).toBe('1, 2, 3');
  expect(of({ tint: 'color', color: '#ff8000' })['--rien-glass-tint']).toBe(
    '255, 128, 0',
  );
  // White glass stays thin enough for white text
  expect(Number(of({ tint: 'light' })['--rien-glass-fill'])).toBeLessThan(0.2);
});

test('the balanced style is the default', () => {
  expect(defaultGlass).toMatchObject(glassStyles.balanced);
});
