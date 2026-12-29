import { parseLibrary, type Json } from '@/plugins/api-server/backend/browse';
import { apiServerRead } from '@/providers/retry-blocked';

import type { MusicPlayerAppElement } from '@/types/music-player-app-element';

type Release = { id: string; title: string; artist: string; published: number };

const subscriptions = async (
  app: MusicPlayerAppElement,
  signal: AbortSignal,
) => {
  const artists = new Map<string, string>();
  const seen = new Set<string>();
  let next: string | null = null;
  do {
    const body = next
      ? { continuation: next }
      : { browseId: 'FEmusic_library_corpus_artists' };
    const response = await app.networkManager.fetch<Json, typeof body>(
      `/browse?${apiServerRead}`,
      body,
    );
    signal.throwIfAborted();
    if (!response) throw new Error('No subscription list');
    const page = parseLibrary(response);
    for (const { id, title } of page.items) {
      if (/^UC[\w-]{22}$/.test(id)) artists.set(id, title);
    }
    next = page.continuation;
    if (next && seen.has(next)) throw new Error('Repeated subscription page');
    if (next) seen.add(next);
  } while (next);
  return artists;
};

const uploads = async (
  channel: string,
  artist: string,
  signal: AbortSignal,
) => {
  const response = await fetch(
    `https://www.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com/feeds/videos.xml?channel_id=${channel}`,
    {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    },
  );
  if (!response.ok) throw new Error('No feed');
  const xml = new DOMParser().parseFromString(
    await response.text(),
    'application/xml',
  );
  if (xml.documentElement.localName !== 'feed') throw new Error('Invalid feed');
  const releases: Release[] = [];
  for (const entry of xml.querySelectorAll('entry')) {
    const id = entry
      .getElementsByTagNameNS('*', 'videoId')[0]
      ?.textContent?.trim();
    const title = entry.querySelector('title')?.textContent?.trim();
    const published = Date.parse(
      entry.querySelector('published')?.textContent ?? '',
    );
    if (
      id &&
      /^[\w-]{11}$/.test(id) &&
      title &&
      Number.isFinite(published) &&
      published <= Date.now()
    ) {
      releases.push({ id, title, artist, published });
    }
  }
  return releases;
};

// Read the account's subscriptions on each open. Only public channel entries
// can be reused between visits to the feed.
export const createFeed = () => {
  const cache = new Map<string, { until: number; items: Release[] }>();
  return async (
    app: MusicPlayerAppElement,
    signal: AbortSignal,
    refresh: boolean,
    progress: (done: number, total: number) => void,
  ) => {
    const artists = await subscriptions(app, signal);
    for (const id of cache.keys()) {
      if (!artists.has(id)) cache.delete(id);
    }
    const channels = artists.entries();
    const releases = new Map<string, Release>();
    let failed = 0;
    let done = 0;
    const load = async () => {
      for (const [channel, artist] of channels) {
        signal.throwIfAborted();
        const saved = cache.get(channel);
        try {
          let items = saved?.items;
          if (!saved || refresh || saved.until < Date.now()) {
            items = await uploads(channel, artist, signal);
            signal.throwIfAborted();
            cache.set(channel, { until: Date.now() + 10 * 60_000, items });
          }
          for (const entry of items ?? []) releases.set(entry.id, entry);
        } catch {
          signal.throwIfAborted();
          failed++;
        }
        progress(++done, artists.size);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, artists.size) }, load));
    return {
      items: [...releases.values()].sort((a, b) => b.published - a.published),
      failed,
    };
  };
};
