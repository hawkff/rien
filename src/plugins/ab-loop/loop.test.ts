import { test, expect } from '@playwright/test';

import { nextLoop } from './loop';

test('presses set the start, the end, and then end the loop', () => {
  const start = nextLoop({}, 62);
  expect(start).toEqual({ start: 62 });
  const on = nextLoop(start, 90);
  expect(on).toEqual({ start: 62, end: 90 });
  expect(nextLoop(on, 70)).toEqual({});
  // An end before the start is a new start
  expect(nextLoop(start, 30)).toEqual({ start: 30 });
  expect(nextLoop({ start: 0 }, 5)).toEqual({ start: 0, end: 5 });
});
