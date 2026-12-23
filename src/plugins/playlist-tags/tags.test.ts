import { test, expect } from '@playwright/test';

import { allTags, hasTag, readTags } from './tags';

test('tags come from a text once each, whatever their case', () => {
  expect(readTags(' Gym, calm ,gym,, Road trip ')).toEqual([
    'Gym',
    'calm',
    'Road trip',
  ]);
  expect(readTags('  ')).toEqual([]);
  expect(allTags({ a: ['Gym', 'calm'], b: ['gym', 'Alt'], c: [] })).toEqual([
    'Alt',
    'calm',
    'Gym',
  ]);
});

test('one button stands for a tag in every case it was written in', () => {
  expect(hasTag(['calm', 'gym'], 'Gym')).toBe(true);
  expect(hasTag(['gym bag'], 'Gym')).toBe(false);
  expect(hasTag(undefined, 'Gym')).toBe(false);
});
