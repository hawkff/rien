import { test, expect } from '@playwright/test';

import { canvasIn, canvasRequest } from './canvas';

test('a canvas is asked for by track, and its video read from the answer', () => {
  const request = canvasRequest('0VjIjW4GlUZAMYd2vXMi3b');
  expect([...request.slice(0, 4)]).toEqual([0x0a, 38, 0x0a, 36]);
  expect(new TextDecoder().decode(request.slice(4))).toBe(
    'spotify:track:0VjIjW4GlUZAMYd2vXMi3b',
  );
  const url = 'https://canvaz.scdn.co/upload/artist/abc/video/0a1b2c.cnvs.mp4';
  const answer = new TextEncoder().encode(`\n\u0012 id${url}\u001a\u0003x`);
  expect(canvasIn(answer)).toBe(url);
  // What an account without canvases gets
  expect(canvasIn(new Uint8Array([0x10, 0x90, 0x1c]))).toBeUndefined();
});
