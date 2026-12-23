import { test, expect } from '@playwright/test';

import { loudnessGain } from './gain';

test('the gain undoes the leveling or raises quiet songs', () => {
  // The player plays a song 1.84 dB over the target at 0.809
  expect(loudnessGain('original', 1.84) * 0.809).toBeCloseTo(1, 2);
  expect(loudnessGain('original', -6)).toBe(1);
  expect(loudnessGain('even', 1.84)).toBe(1);
  expect(loudnessGain('even', -6)).toBeCloseTo(1.995, 2);
  // Not without limit
  expect(loudnessGain('even', -40)).toBeCloseTo(3.98, 2);
  expect([loudnessGain('original'), loudnessGain('even')]).toEqual([1, 1]);
});
