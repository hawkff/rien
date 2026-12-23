import { test, expect } from '@playwright/test';

import { inParts } from './parts';

test('lyrics go out in parts under the limit, none lost', () => {
  const lines = ['aaaa', 'bbbb', 'cccc', 'd'.repeat(20), 'e'];
  const parts = inParts(lines, 10);
  expect(parts.flat()).toEqual(lines);
  expect(parts.slice(0, 2)).toEqual([['aaaa', 'bbbb'], ['cccc']]);
  expect(inParts([])).toEqual([[]]);
});
