import { test, expect } from '@playwright/test';

import { type History, isDue, toRemove, withPlay } from './often';

const day = 24 * 60 * 60 * 1000;
const now = 1000 * day;
const config = { enabled: true, plays: 3, mostSongs: 2, days: 30 };

test('a song is due after enough plays, until it has its file', () => {
  let history: History = {};
  for (let play = 0; play < 3; play++) {
    expect(isDue(history, 'a', config)).toBe(false);
    history = withPlay(history, 'a', 'A', now + play);
  }
  expect(isDue(history, 'a', config)).toBe(true);
  const { a } = history;
  expect(isDue({ a: { ...a, file: 'a.mp3' } }, 'a', config)).toBe(false);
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
