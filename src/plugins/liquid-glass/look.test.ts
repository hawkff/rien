import { test, expect } from '@playwright/test';

import {
  chooseLook,
  defaultGlass,
  glassStyles,
  glassVariables,
  hasLook,
  lookOf,
} from './look';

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

test("a look of one's own is kept when a style is chosen", () => {
  const mine = { ...defaultGlass, opacity: 3, shine: 54, radius: 36 };
  const styled = { ...mine, ...chooseLook(mine, glassStyles.frosted) };
  expect(hasLook(styled, glassStyles.frosted)).toBe(true);
  expect(styled.unsaved).toEqual(lookOf(mine));
  // From one style to the next: the look of one's own is still there
  const next = { ...styled, ...chooseLook(styled, glassStyles.capsule) };
  expect(next.unsaved).toEqual(lookOf(mine));
  const back = { ...next, ...chooseLook(next, next.unsaved!) };
  expect(lookOf(back)).toEqual(lookOf(mine));
});

test('a look that is saved does not take the place of the last one', () => {
  const mine = { ...defaultGlass, blur: 33 };
  const { frosted } = glassStyles;
  const saved = { ...mine, saved: { Mine: lookOf(mine) } };
  expect(chooseLook(saved, frosted)).not.toHaveProperty('unsaved');
  const deleted = { ...mine, saved: { Mine: null } };
  expect(chooseLook(deleted, frosted).unsaved).toEqual(lookOf(mine));
});

test("a color of one's own on a ready-made style is kept too", () => {
  const night = lookOf({ ...defaultGlass, blur: 33 });
  const orange = { ...defaultGlass, tint: 'color', color: '#ff8000' } as const;
  // The next style keeps the color, a look of one's own replaces it
  expect(chooseLook(orange, glassStyles.frosted)).not.toHaveProperty('unsaved');
  expect(chooseLook(orange, night).unsaved).toEqual(lookOf(orange));
  // Not where the last look has the color already
  const mine = lookOf({ ...orange, blur: 5 });
  expect(chooseLook({ ...orange, unsaved: mine }, night)).not.toHaveProperty(
    'unsaved',
  );
});
