import { createMemo, runWithOwner } from 'solid-js';
import { createStore } from 'solid-js/store';

import { getSongInfo } from '@/providers/song-info-front';

import { reactiveOwner } from './reactive-root';
import { type SearchCache, searchProvider } from './search';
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

// Lyrics are kept for this many songs, so the cache stops growing while the
// app runs. A song that was dropped is searched for again.
const maxCachedSongs = 50;
const searchCache = new Map<VideoId, SearchCache>();

// The store gets copies, so it never shares a provider's state with the cache.
const forStore = (state = nothing): ProviderState => ({
  ...state,
  data: state.data ? { ...state.data } : null,
});

// The names that the listener searched a song by
const renamed = new Map<VideoId, SongInfo>();

const search = (name: ProviderName, info: SongInfo, cache: SearchCache) =>
  searchProvider(
    cache,
    name,
    () => providers[name].search(renamed.get(info.videoId) ?? info),
    (state) => {
      // A new title or a dropped entry can mean a newer search for this song.
      if (
        searchCache.get(info.videoId) === cache &&
        getSongInfo().videoId === info.videoId
      ) {
        setLyricsStore('lyrics', (old) => ({
          ...old,
          [name]: forStore(state),
        }));
      }
    },
  );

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
    search(name, info, known);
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
