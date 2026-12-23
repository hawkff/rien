import { net } from 'electron';

import { sameSong, type Song } from '@/utils/song-match';

import type { Service } from './services';

const ask = async <T>(address: string, query: Record<string, string>) => {
  const response = await net.fetch(
    `${address}?${new URLSearchParams(query).toString()}`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!response.ok) throw new Error(`The search answered ${response.status}`);
  return (await response.json()) as T;
};

const finders: Record<Service, (song: Song) => Promise<string | undefined>> = {
  // Spotify's own search needs an account; ListenBrainz knows its songs
  'spotify': async ({ title, artist, album }) => {
    const [found] = await ask<{ spotify_track_ids?: string[] }[]>(
      'https://labs.api.listenbrainz.org/spotify-id-from-metadata/json',
      { artist_name: artist, release_name: album ?? '', track_name: title },
    );
    const id = found?.spotify_track_ids?.[0];
    return id && `https://open.spotify.com/track/${id}`;
  },
  'apple-music': async (song) => {
    const { results } = await ask<{
      results: {
        trackName: string;
        artistName: string;
        trackTimeMillis: number;
        trackViewUrl: string;
      }[];
    }>('https://itunes.apple.com/search', {
      term: `${song.artist} ${song.title}`,
      entity: 'song',
      limit: '10',
    });
    const found = results.find((it) =>
      sameSong(song, {
        title: it.trackName,
        artist: it.artistName,
        seconds: it.trackTimeMillis / 1000,
      }),
    );
    return found?.trackViewUrl.replace(/&uo=\d+/, '');
  },
  'deezer': async (song) => {
    const { data = [] } = await ask<{
      data?: {
        title: string;
        artist: { name: string };
        duration: number;
        link: string;
      }[];
    }>('https://api.deezer.com/search', {
      q: `${song.artist} ${song.title}`,
      limit: '10',
    });
    return data.find((it) =>
      sameSong(song, {
        title: it.title,
        artist: it.artist.name,
        seconds: it.duration,
      }),
    )?.link;
  },
};

// Where a listener can look for themselves
const searches: Record<Service, string> = {
  'spotify': 'https://open.spotify.com/search/',
  'apple-music': 'https://music.apple.com/search?term=',
  'deezer': 'https://www.deezer.com/search/',
};

/** The song's address on a service, or a search for it there */
export const findSong = async (service: Service, song: Song) => {
  const url = await finders[service](song).catch((error: unknown) => {
    console.warn('song-links:', error);
    return undefined;
  });
  return url
    ? { url, exact: true }
    : {
        url:
          searches[service] +
          encodeURIComponent(`${song.artist} ${song.title}`),
        exact: false,
      };
};
