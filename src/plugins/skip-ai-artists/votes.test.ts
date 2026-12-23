import { test, expect } from '@playwright/test';

import { aiShare, readVotes } from './votes';

const row = (name: string, ai: number, human: number, platform = 'music') => ({
  id: name.toLowerCase(),
  name,
  platform,
  ai_votes: ai,
  human_votes: human,
});
const list = {
  last_updated_utc: 'x',
  artists: [
    row('Fake  Band', 40, 2),
    row('Disputed', 5, 5),
    row('Few Votes', 3, 0),
    row('One Vote', 1, 0),
    row('Channel', 90, 0, 'video'),
    { name: 'Broken' },
  ],
};
const limits = { minVotes: 5, minShare: 70, never: [] as string[] };

test('an artist counts as AI by enough votes with enough of them for AI', () => {
  const votes = readVotes(list);
  expect(Object.keys(votes)).toEqual(['fake band', 'disputed', 'few votes']);
  expect(aiShare(votes, 'FAKE BAND ', limits)).toBe(95);
  expect(aiShare(votes, 'Disputed', limits)).toBeUndefined();
  expect(aiShare(votes, 'Few Votes', limits)).toBeUndefined();
  expect(aiShare(votes, 'Few Votes', { ...limits, minVotes: 3 })).toBe(100);
  expect(aiShare(votes, 'Channel', limits)).toBeUndefined();
  expect(aiShare(votes, 'constructor', limits)).toBeUndefined();
  expect(
    aiShare(votes, 'Fake Band', { ...limits, never: ['fake band'] }),
  ).toBeUndefined();
  expect(readVotes(list.artists)).toEqual(votes);
  expect(() => readVotes({ message: 'Not found' })).toThrow();
});
