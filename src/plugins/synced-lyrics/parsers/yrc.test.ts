import { test, expect } from '@playwright/test';

import { parseYrc } from './yrc';

test('NetEase words are read, brackets in them too', () => {
  const lines = parseYrc(
    '{"t":0,"c":[{"tx":"by"}]}\n[100,900](100,400,0)Oh (200,500,0)(hey) you',
  );
  expect(lines).toHaveLength(1);
  expect(lines[0].words).toEqual([
    { timeInMs: 100, duration: 400, text: 'Oh ' },
    { timeInMs: 200, duration: 500, text: '(hey) you' },
  ]);
});
