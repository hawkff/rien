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

test('a quieter target takes loud and quiet songs to one level', () => {
  // In dB: what the player leaves of the song, then the gain
  const level = (loudnessDb: number) =>
    Math.min(loudnessDb, 0) +
    20 * Math.log10(loudnessGain('even', loudnessDb, -14));
  expect(level(3)).toBeCloseTo(-7);
  expect(level(-2)).toBeCloseTo(-7);
  expect(level(-12)).toBeCloseTo(-7);
  // Up to the most it may raise
  expect(loudnessGain('even', -20, -7, 6)).toBeCloseTo(1.995, 2);
});
