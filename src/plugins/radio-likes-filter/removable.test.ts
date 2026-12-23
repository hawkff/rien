import { test, expect } from '@playwright/test';

import { removable } from './removable';

import type { QueueItem } from '@/types/datahost-get-state';

const song = (videoId: string, playlistId = 'RDAMVMx', selected = false) =>
  ({
    playlistPanelVideoRenderer: {
      videoId,
      selected,
      navigationEndpoint: { watchEndpoint: { playlistId } },
    },
  }) as unknown as QueueItem;
const names = (...ids: string[]) => ids.map((id) => song(id));

test('asks for the next songs of a mix, then removes the ones with few likes', () => {
  const queue = {
    items: [song('now', 'RDAMVMx', true)],
    automixItems: names('a', 'b', 'c', 'd'),
  };
  const likes = new Map<string, number | undefined>();
  expect(removable(queue, likes, 1000)).toEqual({ ask: 'a' });
  likes.set('a', 5000).set('b', 12);
  expect(removable(queue, likes, 1000)).toEqual({
    remove: { type: 'REMOVE_AUTOMIX_ITEM', payload: 1 },
  });
  // An unknown count stays, and so do the last songs
  likes.set('b', undefined).set('c', 5000).set('d', 5000);
  expect(removable(queue, likes, 1000)).toBeUndefined();
  likes.set('c', 1);
  expect(
    removable({ ...queue, automixItems: names('a', 'c') }, likes, 1000),
  ).toBeUndefined();
});

test('leaves what the listener chose', () => {
  const likes = new Map([['bad', 1]]);
  for (const list of ['PLmine', 'OLAK5uy_album', 'RDCLAK5uy_editors']) {
    const items = [
      song('now', list, true),
      ...['bad', 'bad', 'bad', 'bad', 'bad'].map((id) => song(id, list)),
    ];
    expect(removable({ items, automixItems: [] }, likes, 1000)).toBeUndefined();
  }
  // A started mix is in the queue itself; songs already played stay
  const items = [
    song('bad'),
    song('now', 'RDAMVMx', true),
    ...names('bad', 'x', 'y', 'z'),
  ];
  expect(removable({ items, automixItems: [] }, likes, 1000)).toEqual({
    remove: { type: 'REMOVE_ITEM', payload: 2 },
  });
});
