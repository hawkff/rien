import { test, expect } from '@playwright/test';

import { sameSong } from './song-match';

test('a song is the same by title, artist and length', () => {
  const song = { title: 'Déjà Vu', artist: 'Beyoncé', seconds: 240 };
  expect(
    sameSong(song, {
      title: 'Deja Vu (feat. JAY-Z)',
      artist: 'Beyoncé, JAY-Z',
      seconds: 243,
    }),
  ).toBe(true);
  expect(sameSong(song, { ...song, title: 'Deja Vu Live' })).toBe(false);
  expect(sameSong(song, { ...song, artist: 'Olivia Rodrigo' })).toBe(false);
  // Another version
  expect(sameSong(song, { ...song, seconds: 300 })).toBe(false);
  expect(sameSong({ title: '!!!', artist: 'x' }, song)).toBe(false);
  // Not only Latin letters
  expect(
    sameSong(
      { title: '夜に駆ける', artist: 'YOASOBI' },
      { title: '夜に駆ける', artist: 'YOASOBI' },
    ),
  ).toBe(true);
});
