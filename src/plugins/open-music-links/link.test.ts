import { test, expect } from '@playwright/test';

import { isShortLink, readLink } from './link';

const read = (text: string) => {
  const link = readLink(text);
  return link && [link.service, link.kind, link.id];
};

test('links of the four services are told apart', () => {
  const id = '0VjIjW4GlUZAMYd2vXMi3b';
  expect(read(`https://open.spotify.com/intl-de/track/${id}?si=1`)).toEqual([
    'spotify',
    'song',
    id,
  ]);
  expect(read(`spotify:album:${id}`)).toEqual(['spotify', 'album', id]);
  expect(
    read(
      'https://music.apple.com/de/album/after-hours/1499378108?i=1499378615',
    ),
  ).toEqual(['apple-music', 'song', '1499378615']);
  expect(read('https://music.apple.com/us/playlist/hits/pl.f4d106')).toEqual([
    'apple-music',
    'playlist',
    'pl.f4d106',
  ]);
  expect(read('https://www.deezer.com/en/playlist/3155776842')).toEqual([
    'deezer',
    'playlist',
    '3155776842',
  ]);
  expect(read('https://tidal.com/browse/album/1/track/134858527/u')).toEqual([
    'tidal',
    'song',
    '134858527',
  ]);
  expect(isShortLink('https://spotify.link/abc')).toBe(true);
});

test('other text is left to the page', () => {
  for (const text of [
    'blinding lights',
    'https://open.spotify.com/',
    'https://example.com/track/0VjIjW4GlUZAMYd2vXMi3b',
    'see https://www.deezer.com/track/1',
    'https://music.apple.com/us/browse',
    'https://www.deezer.com/track',
    'https://tidal.com/browse/mix/0019f2a',
  ]) {
    expect(readLink(text)).toBeUndefined();
  }
});
