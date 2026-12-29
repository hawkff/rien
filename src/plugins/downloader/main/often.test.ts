import { unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { test, expect } from '@playwright/test';

import { type History, isDue, toRemove, withPlay } from './often';

const day = 24 * 60 * 60 * 1000;
const now = 1000 * day;
const config = { enabled: true, plays: 3, mostSongs: 2, days: 30 };

test('a song is due after enough plays, until it has its file', () => {
  let history: History = {};
  for (let play = 0; play < 3; play++) {
    expect(isDue(history, 'a', config, '.', 'mp3')).toBe(false);
    history = withPlay(history, 'a', 'A', now + play);
  }
  expect(isDue(history, 'a', config, '.', 'mp3')).toBe(true);
  const { a } = history;
  expect(isDue({ a: { ...a, file: 'a.mp3' } }, 'a', config, '.', 'mp3')).toBe(
    false,
  );
});

test('old plays stop counting, and songs without a file are forgotten', () => {
  const old = { title: '', plays: [now - 70 * day, now - 65 * day] };
  const history = withPlay(
    { a: old, b: old, c: { ...old, file: 'c.mp3' } },
    'a',
    'A',
    now,
  );
  expect(history.a.plays).toEqual([now]);
  expect(Object.keys(history).sort()).toEqual(['a', 'c']);
});

test('a pin protects its file and aliases from age and the song limit', () => {
  const old = { title: 'A', plays: [now - 70 * day], file: 'a.mp3' };
  const history = {
    a: { ...old, pinned: true },
    alias: old,
    older: { title: 'B', plays: [now - day], file: 'b.mp3' },
    newer: { title: 'C', plays: [now], file: 'c.mp3' },
  };
  expect(toRemove(history, config, now)).toEqual(['older']);
  expect(toRemove(history, { ...config, days: 0 }, now)).toEqual(['older']);
  expect(withPlay(history, 'a', 'A', now).a.pinned).toBe(true);
  const unpinned = { ...history, a: old };
  expect(toRemove(unpinned, config, now).sort()).toEqual(['a', 'alias']);
});

test('no downloads when pins fill the limit', () => {
  const song = { title: 'A', plays: [now, now, now] };
  const pinned = { ...song, pinned: true, file: 'a.mp3' };
  const history = { pinned, alias: pinned, song };
  expect(isDue(history, 'song', config, '.', 'mp3')).toBe(true);
  const full = { ...history, b: { ...pinned, file: 'b.mp3' } };
  expect(isDue(full, 'song', config, '.', 'mp3')).toBe(false);
  expect(toRemove(full, { ...config, mostSongs: 1 }, now)).toEqual([]);
});

test('a name collision suppresses repeat lookups without claiming the file', () => {
  const path = test.info().outputPath('existing.mp3');
  writeFileSync(path, '');
  const song = {
    title: 'A',
    plays: [now, now, now],
    occupied: { path, preset: 'mp3' },
  };
  const history = withPlay({ a: song }, 'a', 'A', now);
  expect(isDue(history, 'a', config, dirname(path), 'mp3')).toBe(false);
  expect(toRemove(history, config, now + 90 * day)).toEqual([]);
  expect(isDue(history, 'a', config, dirname(path), 'm4a')).toBe(true);
  expect(isDue(history, 'a', config, 'other', 'mp3')).toBe(true);
  unlinkSync(path);
  expect(isDue(history, 'a', config, dirname(path), 'mp3')).toBe(true);
});

test('files go when unused for long, or when there are too many', () => {
  const song = (days: number, file = true) => ({
    title: '',
    plays: [now - days * day],
    file: file ? 'x.mp3' : undefined,
  });
  const history = {
    old: song(40),
    third: song(9),
    first: song(1),
    second: song(5),
    never: song(90, false),
  };
  expect(toRemove(history, config, now).sort()).toEqual(['old', 'third']);
  expect(toRemove(history, { ...config, days: 0, mostSongs: 9 }, now)).toEqual(
    [],
  );
});
