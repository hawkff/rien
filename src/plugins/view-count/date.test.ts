import { test, expect } from '@playwright/test';

import { uploadDate } from './date';

test('upload dates preserve the published day and use whole calendar months', () => {
  const format = uploadDate('en-US');
  const now = new Date('2026-03-01T10:00:00Z');
  expect(format('2024-12-31T23:00:00-08:00', 'exact')).toBe('Dec 31, 2024');
  expect(format('2026-02-28', 'relative', now)).toBe('yesterday');
  expect(format('2026-02-01', 'relative', now)).toBe('last month');
  expect(format('2024-03-01', 'relative', now)).toBe('2 years ago');
  expect(format('2026-02-31', 'exact')).toBe('');
  expect(format('', 'relative', now)).toBe('');
});
