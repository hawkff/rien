import { expect, test } from '@playwright/test';

import { LRCLib, RateLimitError } from './LRCLib';

import { setConfig } from '../renderer/signals';

import type { SyncedLyricsPluginConfig } from '../types';

const song = {
  title: 'Title',
  alternativeTitle: 'Other title',
  artist: 'Artist',
  songDuration: 120,
  videoId: 'one',
};

const start = Date.UTC(2026, 0, 1);
for (const [header, delay] of [
  ['7', 7000],
  [new Date(start + 35_000).toUTCString(), 35_000],
  ['-1', 60_000],
  [null, 60_000],
] as const) {
  test(`LRCLib shares a fallback search's cooldown: ${header ?? 'no header'}`, async () => {
    const provider = new LRCLib();
    const originalFetch = globalThis.fetch;
    const originalNow = Date.now;
    let now = start;
    let calls = 0;
    try {
      Date.now = () => now;
      setConfig({ showLyricsEvenIfInexact: true } as SyncedLyricsPluginConfig);
      globalThis.fetch = () => {
        calls++;
        if (calls !== 2) return Promise.resolve(Response.json([]));
        return Promise.resolve(
          new Response(null, {
            status: 429,
            headers: header ? { 'Retry-After': header } : {},
          }),
        );
      };
      await expect(provider.search(song)).rejects.toMatchObject({
        retryAt: start + delay,
      });
      now += delay - 1;
      const next = { ...song, videoId: 'two', title: 'Next' };
      await expect(provider.search(next)).rejects.toBeInstanceOf(
        RateLimitError,
      );
      expect(calls).toBe(2);
      now++;
      setConfig(null);
      expect(await provider.search(song)).toBeNull();
      expect(calls).toBe(3);
    } finally {
      setConfig(null);
      Date.now = originalNow;
      globalThis.fetch = originalFetch;
    }
  });
}
