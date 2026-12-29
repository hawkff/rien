import { expect, test } from '@playwright/test';

import { type SearchCache, searchProvider } from './search';

import { ProviderNames } from '../providers';
import { RateLimitError } from '../providers/LRCLib';

const name = ProviderNames.LRCLib;
const found = { title: 'Result', artists: [] };

test('retry skips a busy provider but keeps other results and misses', async () => {
  const cache: SearchCache = {};
  const states: string[] = [];
  const publish = ({ state }: { state: string }) => states.push(state);
  const limited = () => Promise.reject(new RateLimitError(Date.now() + 60_000));
  const request = () => Promise.resolve(found);
  await searchProvider(cache, name, limited, publish);
  await searchProvider(cache, name, request, publish);
  expect(states).toEqual(['fetching', 'error']);

  const other = ProviderNames.YTMusic;
  await searchProvider(cache, other, () => Promise.resolve(null), publish);
  await searchProvider(cache, other, request, publish);
  expect(cache[other]).toMatchObject({ state: 'done', data: null });
  expect(states).toEqual(['fetching', 'error', 'fetching', 'done']);
});

test('a cached failure can recover once, even with simultaneous retries', async () => {
  const cache: SearchCache = {
    [name]: { state: 'error', data: null, error: new Error('offline') },
  };
  let calls = 0;
  const retry = () =>
    searchProvider(
      cache,
      name,
      () => {
        calls++;
        return Promise.resolve(found);
      },
      () => {},
    );
  await Promise.all([retry(), retry()]);
  await retry();
  expect(calls).toBe(1);
  expect(cache[name]).toMatchObject({ state: 'done', data: found });
});

test('an older response cannot replace a newer search', async () => {
  const cache: SearchCache = {};
  const published: string[] = [];
  let finish!: () => void;
  const pending = new Promise<null>((resolve) => {
    finish = () => resolve(null);
  });
  const publish = ({ state }: { state: string }) => published.push(state);
  const first = searchProvider(cache, name, () => pending, publish);
  delete cache[name];
  await searchProvider(cache, name, () => Promise.resolve(found), publish);
  finish();
  await first;
  expect(cache[name]).toMatchObject({ state: 'done', data: found });
  expect(published).toEqual(['fetching', 'fetching', 'done']);
});
