import { createMemo, runWithOwner } from 'solid-js';
import { createStore } from 'solid-js/store';

import { getSongInfo } from '@/providers/song-info-front';

import { reactiveOwner } from './reactive-root';
import { config } from './signals';

import {
  type ProviderName,
  providerNames,
  providersFor,
  type ProviderState,
} from '../providers';
import { providers } from '../providers/renderer';

import type { SongInfo } from '@/providers/song-info';

type LyricsStore = {
  provider: ProviderName;
  current: ProviderState;
  lyrics: Record<ProviderName, ProviderState>;
};

// What a provider that wasn't asked shows
const nothing: ProviderState = { state: 'done', data: null, error: null };

export const [lyricsStore, setLyricsStore] = createStore<LyricsStore>({
  provider: providerNames[0],
  lyrics: Object.fromEntries(
    providerNames.map((name) => [name, nothing]),
  ) as LyricsStore['lyrics'],
  get current(): ProviderState {
    return this.lyrics[this.provider];
  },
});

export const currentLyrics = runWithOwner(reactiveOwner, () =>
  createMemo(() => {
    const provider = lyricsStore.provider;
    return lyricsStore.lyrics[provider];
  }),
)!;

type VideoId = string;

type SearchCache = Partial<Record<ProviderName, ProviderState>>;

// Lyrics are kept for this many songs, so the cache stops growing while the
// app runs. A song that was dropped is searched for again.
const maxCachedSongs = 50;
const searchCache = new Map<VideoId, SearchCache>();

// The store gets copies, so it never shares a provider's state with the cache.
const forStore = (state = nothing): ProviderState => ({
  ...state,
  data: state.data ? { ...state.data } : null,
});

// Searches one provider. The result goes into the song's cache entry, and
// into the store while that song is the current one and the entry is still the
// song's: an entry that was dropped can have a newer one in its place.
// The names that the listener searched a song by
const renamed = new Map<VideoId, SongInfo>();

const search = (
  providerName: ProviderName,
  info: SongInfo,
  cache: SearchCache,
) => {
  const update = (state: ProviderState) => {
    cache[providerName] = state;
    if (
      searchCache.get(info.videoId) === cache &&
      getSongInfo().videoId === info.videoId
    ) {
      setLyricsStore('lyrics', (old) => ({
        ...old,
        [providerName]: forStore(state),
      }));
    }
  };

  update({ state: 'fetching', data: null, error: null });
  providers[providerName]
    .search(renamed.get(info.videoId) ?? info)
    .then((data) => update({ state: 'done', data, error: null }))
    .catch((error: Error) => {
      console.error(error);
      update({ state: 'error', data: null, error });
    });
};

export const fetchLyrics = (info: SongInfo) => {
  let cache = searchCache.get(info.videoId);
  if (!cache) {
    cache = {};
    searchCache.set(info.videoId, cache);
    if (searchCache.size > maxCachedSongs) {
      searchCache.delete(searchCache.keys().next().value!);
    }
  }
  const known = cache;
  // Searches still under way add their results when they arrive.
  if (getSongInfo().videoId === info.videoId) {
    setLyricsStore(
      'lyrics',
      Object.fromEntries(
        providerNames.map((name) => [name, forStore(known[name])]),
      ) as LyricsStore['lyrics'],
    );
  }
  for (const name of providersFor(config()?.wordSync)) {
    if (!known[name]) search(name, info, known);
  }
};

export const retrySearch = (provider: ProviderName, info: SongInfo) => {
  const cache = searchCache.get(info.videoId);
  if (cache) search(provider, info, cache);
  else fetchLyrics(info);
};

/** Asks every provider again, by the names in `info` */
export const searchAs = (info: SongInfo) => {
  renamed.set(info.videoId, info);
  searchCache.delete(info.videoId);
  fetchLyrics(info);
};
