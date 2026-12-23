import { test, expect } from '@playwright/test';

import { videoIdIn } from './link';

test('a song is read from its links or its ID', () => {
  const id = 'J7p4bzqLvCw';
  for (const text of [
    id,
    ` https://music.example.com/watch?v=${id}&list=RD `,
    `https://www.example.com/watch?list=RD&v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.example.com/live/${id}?feature=share`,
    `https://www.example.com/embed/${id}`,
  ]) {
    expect(videoIdIn(text)).toBe(id);
  }
  expect(videoIdIn('Blinding Lights')).toBeUndefined();
  expect(videoIdIn(`${id}x`)).toBeUndefined();
});
