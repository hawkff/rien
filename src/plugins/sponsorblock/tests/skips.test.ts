import { test, expect } from '@playwright/test';
import { Window } from 'happy-dom';

import { sortSegments } from '../segments';
import { createSkips } from '../skips';

import type { MusicPlayer } from '@/types/music-player';

const parts = () =>
  sortSegments([
    [4, 8],
    [2, 5],
    [12, 14],
  ]);

let window: Window;
test.afterEach(async () => {
  await window.happyDOM.close();
});

const player = () => {
  window = new Window();
  const { document, Event } = window;
  const api = Object.assign(document.createElement('div'), {
    id: 'movie_player',
    song: 'first',
    getVideoData() {
      return { video_id: this.song };
    },
  });
  const video = document.createElement('video');
  Object.defineProperties(video, {
    currentTime: { value: 0, writable: true },
    duration: { value: 60 },
  });
  api.append(video);
  document.body.append(api);

  const timers = new Set<() => void>();
  Object.assign(window, {
    setTimeout(run: () => void) {
      timers.add(run);
      return run;
    },
    clearTimeout(run: () => void) {
      timers.delete(run);
    },
  });
  const skips = createSkips();
  skips.receive('first', parts());
  skips.attach(
    video as unknown as HTMLVideoElement,
    api as unknown as MusicPlayer,
    'Undo',
  );
  const tick = (time: number) => {
    video.currentTime = time;
    video.dispatchEvent(new Event('timeupdate'));
    return video.currentTime;
  };
  const undo = () =>
    document.querySelector<import('happy-dom').HTMLButtonElement>(
      '[role="status"] button',
    )!;
  return { api, video, skips, timers, tick, undo };
};

test('Undo replays the merged segment once, even after duplicate replies', () => {
  const { video, skips, tick, undo } = player();
  expect(tick(6)).toBe(8);
  expect(undo().textContent).toBe('Undo');
  expect(undo().type).toBe('button');
  undo().click();
  expect(video.currentTime).toBe(2);
  expect(undo()).toBeNull();
  skips.receive('first', parts());
  expect(tick(2)).toBe(2);
  expect(tick(7)).toBe(7);
  expect(tick(8)).toBe(8);
  expect(tick(3)).toBe(8);
});

test('Only the latest skip can be undone, until its timer expires', () => {
  const { video, timers, tick, undo } = player();
  tick(3);
  const earlier = undo();
  expect(tick(13)).toBe(14);
  expect(timers.size).toBe(1);
  earlier.click();
  expect(video.currentTime).toBe(14);
  undo().click();
  expect(video.currentTime).toBe(12);
  expect(timers.size).toBe(0);
  tick(3);
  const expired = undo();
  for (const run of timers) run();
  expect(undo()).toBeNull();
  expired.click();
  expect(video.currentTime).toBe(8);
});

test('A different song or an ad cannot receive the old seek', () => {
  const { api, video, skips, tick, undo } = player();
  tick(3);
  api.classList.add('ad-showing');
  undo().click();
  expect(video.currentTime).toBe(8);
  expect(tick(3)).toBe(3);
  api.classList.remove('ad-showing');
  tick(3);
  api.song = 'second';
  undo().click();
  expect(video.currentTime).toBe(8);
  skips.receive('second', [[20, 25]]);
  skips.receive('first', parts());
  expect(tick(3)).toBe(3);
  expect(tick(21)).toBe(25);
  api.song = 'third';
  api.dispatchEvent(new window.Event('videodatachange'));
  expect(undo()).toBeNull();
  expect(tick(21)).toBe(21);
});

test('Emptying the video or disabling removes pending undo and skips', () => {
  const { video, skips, timers, tick, undo } = player();
  tick(3);
  video.dispatchEvent(new window.Event('emptied'));
  expect(undo()).toBeNull();
  expect(tick(3)).toBe(3);
  skips.receive('first', parts());
  expect(tick(3)).toBe(8);
  skips.stop();
  expect(timers.size).toBe(0);
  expect(window.document.querySelector('[role="status"]')).toBeNull();
  expect(tick(3)).toBe(3);
});
