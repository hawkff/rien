import { test, expect } from '@playwright/test';

import { leaveStuckSongs } from './stuck-song';

const setup = (moves: boolean[], saved = new Map<string, string>()) => {
  const player = { id: 'one', time: 0, state: 3, status: 'OK' };
  const loads: [string, number][] = [];
  let reloads = 0;
  let clock = 0;
  let asked = 0;
  const check = leaveStuckSongs(
    {
      getVideoData: () => ({
        video_id: player.id,
        title: '',
        author: '',
        list: '',
      }),
      getCurrentTime: () => player.time,
      getPlayerState: () => player.state,
      getPlayerResponse: () =>
        ({ playabilityStatus: { status: player.status } }) as never,
      loadVideoById: (id, at) => loads.push([id, at]),
      getUserPlaybackQualityPreference: () => 'auto' as never,
    },
    () => Promise.resolve(moves[asked++] ?? false),
    () => reloads++,
    {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value),
    },
    () => clock,
  );
  const pass = async (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      clock += 1000;
      await check();
    }
  };
  return { player, loads, pass, asked: () => asked, reloads: () => reloads };
};

test('a song that waits goes on from its second through the next exit', async () => {
  const { player, loads, pass, asked } = setup([true, true]);
  player.time = 42;
  await pass(8);
  expect(asked()).toBe(0);
  await pass(2);
  expect([asked(), loads]).toEqual([1, [['one', 42]]]);
  // It plays now, then the listener pauses it
  player.state = 1;
  player.time = 43;
  await pass(1);
  player.state = 2;
  await pass(60);
  expect(asked()).toBe(1);
});

test('without exits a waiting song loads once more, a refused one stays', async () => {
  const waiting = setup([]);
  await waiting.pass(120);
  expect(waiting.loads).toEqual([['one', 0]]);
  const refused = setup([]);
  refused.player.state = -1;
  refused.player.status = 'UNPLAYABLE';
  await refused.pass(120);
  expect([refused.loads, refused.reloads()]).toEqual([[], 0]);
});

test('a song stuck without exits leaves through one that comes later', async () => {
  const saved = new Map<string, string>();
  await setup([], saved).pass(120);
  const { loads, pass } = setup(
    [...Array<boolean>(12).fill(false), true],
    saved,
  );
  await pass(130);
  expect(loads).toHaveLength(2);
});

test('a refused song gets the page anew on the next exit', async () => {
  const { player, loads, pass, reloads } = setup([true]);
  player.state = -1;
  player.status = 'UNPLAYABLE';
  await pass(12);
  expect([loads, reloads()]).toEqual([[], 1]);
});

test('the tries for a song count across reloads', async () => {
  const saved = new Map<string, string>();
  let asked = 0;
  for (let page = 0; page < 8; page++) {
    const song = setup([true], saved);
    song.player.state = -1;
    song.player.status = 'UNPLAYABLE';
    await song.pass(12);
    asked += song.asked();
  }
  expect(asked).toBe(5);
});
