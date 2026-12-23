import { test, expect } from '@playwright/test';

import { shuffledItems, songOf } from './queue';

import type { QueueItem } from '@/types/datahost-get-state';

const item = (videoId: string, selected = false) =>
  ({ playlistPanelVideoRenderer: { videoId, selected } }) as QueueItem;
const ids = (items: QueueItem[]) =>
  items.map((it) => `${songOf(it)?.videoId}${songOf(it)?.selected ? '*' : ''}`);

test('a shuffle keeps the song that plays, first in the new order', () => {
  // The server marks its own first song as the one that plays
  const server = [item('a', true), item('c'), item('b')];
  const playing = item('b', true);
  expect(ids(shuffledItems(playing, server, true))).toEqual(['b*', 'a', 'c']);
  expect(ids(shuffledItems(playing, server, false))).toEqual(['a', 'c', 'b*']);
  expect(ids(server)).toEqual(['a*', 'c', 'b']);
  // Never without the song that plays
  expect(ids(shuffledItems(item('x', true), server, true))[0]).toBe('x*');
});

test('a shuffle keeps both copies of a song', () => {
  const playing = item('a', true);
  const server = [item('a', true), item('b'), item('a')];
  expect(ids(shuffledItems(playing, server, true))).toEqual(['a*', 'b', 'a']);
});

test('a song put in keeps the place of the one it stands for', () => {
  const server = [item('a', true), item('video'), item('c')];
  const playing = item('song', true);
  const replaced = new Map([['song', 'video']]);
  expect(ids(shuffledItems(playing, server, false, replaced))).toEqual([
    'a',
    'song*',
    'c',
  ]);
});
