import { net } from 'electron';

import { isShortLink, type MusicLink, readLink } from './link';

import type { Song } from '@/utils/song-match';

export type Found =
  | { kind: 'song'; song: Song }
  | { kind: 'album'; artist: string; title: string }
  | { kind: 'artist'; artist: string }
  | { kind: 'playlist'; title: string; songs: Song[] };

const get = async (url: string) => {
  const response = await net.fetch(url, {
    credentials: 'omit',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response;
};
const json = async <T>(url: string) => (await (await get(url)).json()) as T;
const page = async (url: string) => (await get(url)).text();

const readers: Record<
  MusicLink['service'],
  (link: MusicLink) => Promise<Found | undefined>
> = {
  // The pages that Spotify makes for embedding hold the names
  'spotify': async ({ kind, id }) => {
    const path = kind === 'song' ? 'track' : kind;
    const html = await page(`https://open.spotify.com/embed/${path}/${id}`);
    const data = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html);
    const entity = data
      ? (
          JSON.parse(data[1]) as {
            props?: {
              pageProps?: {
                state?: {
                  data?: {
                    entity?: {
                      name: string;
                      subtitle?: string;
                      duration?: number;
                      artists?: { name: string }[];
                      trackList?: {
                        title: string;
                        subtitle: string;
                        duration: number;
                      }[];
                    };
                  };
                };
              };
            };
          }
        ).props?.pageProps?.state?.data?.entity
      : undefined;
    if (!entity) return undefined;
    const {
      name,
      subtitle = '',
      duration = 0,
      artists,
      trackList = [],
    } = entity;
    if (kind === 'artist') return { kind, artist: name };
    if (kind === 'album') return { kind, artist: subtitle, title: name };
    if (kind === 'song') {
      const artist = artists?.map((it) => it.name).join(', ') ?? subtitle;
      return { kind, song: { title: name, artist, seconds: duration / 1000 } };
    }
    return {
      kind,
      title: name,
      songs: trackList.map((it) => ({
        title: it.title,
        artist: it.subtitle,
        seconds: it.duration / 1000,
      })),
    };
  },
  'apple-music': async ({ kind, id, country = 'us' }) => {
    if (kind === 'playlist') {
      const html = await page(
        `https://music.apple.com/${country}/playlist/-/${id}`,
      );
      const data =
        /<script type="application\/json" id="serialized-server-data">(.*?)<\/script>/s.exec(
          html,
        );
      if (!data) return undefined;
      const songs: Song[] = [];
      const collect = (part: unknown) => {
        if (!part || typeof part !== 'object') return;
        const { title, artistName, duration } = part as Record<string, unknown>;
        if (
          typeof title === 'string' &&
          typeof artistName === 'string' &&
          typeof duration === 'number'
        ) {
          songs.push({ title, artist: artistName, seconds: duration / 1000 });
        }
        Object.values(part).forEach(collect);
      };
      collect(JSON.parse(data[1]));
      const title = /<meta property="og:title" content="([^"]*)"/.exec(html);
      return { kind, title: title?.[1] ?? '', songs };
    }
    const {
      results: [it],
    } = await json<{
      results: {
        artistName: string;
        trackName?: string;
        collectionName?: string;
        trackTimeMillis?: number;
      }[];
    }>(`https://itunes.apple.com/lookup?id=${id}&country=${country}`);
    if (!it) return undefined;
    const artist = it.artistName;
    if (kind === 'artist') return { kind, artist };
    if (kind === 'album') {
      // Apple adds "- Single" and "- EP" to names
      const title = (it.collectionName ?? '').replace(/ - (Single|EP)$/, '');
      return { kind, artist, title };
    }
    return {
      kind,
      song: {
        title: it.trackName ?? '',
        artist,
        album: it.collectionName,
        seconds: (it.trackTimeMillis ?? 0) / 1000,
      },
    };
  },
  'deezer': async ({ kind, id }) => {
    type Track = {
      title: string;
      duration: number;
      artist: { name: string };
      album?: { title: string };
    };
    const path = kind === 'song' ? 'track' : kind;
    const it = await json<
      Track & {
        name?: string;
        error?: unknown;
        tracks?: { data: Track[] };
      }
    >(`https://api.deezer.com/${path}/${id}`);
    if (it.error) return undefined;
    const songOf = ({ title, artist, album, duration }: Track): Song => ({
      title,
      artist: artist.name,
      album: album?.title,
      seconds: duration,
    });
    if (kind === 'artist') return { kind, artist: it.name ?? '' };
    if (kind === 'album')
      return { kind, artist: it.artist.name, title: it.title };
    if (kind === 'song') return { kind, song: songOf(it) };
    return { kind, title: it.title, songs: it.tracks?.data.map(songOf) ?? [] };
  },
  // Its pages name the song or the album. A playlist's songs need an account.
  'tidal': async ({ kind, id }) => {
    if (kind === 'playlist') return undefined;
    const path = kind === 'song' ? 'track' : kind;
    const html = await page(`https://tidal.com/browse/${path}/${id}`);
    const name = /<meta property="og:title" content="([^"]*)"/
      .exec(html)?.[1]
      .replaceAll('&amp;', '&')
      .replaceAll('&#x27;', "'")
      .replaceAll('&quot;', '"');
    if (!name) return undefined;
    if (kind === 'artist') return { kind, artist: name };
    const [artist, ...rest] = name.split(' - ');
    const title = rest.join(' - ');
    if (!title) return undefined;
    return kind === 'album'
      ? { kind, artist, title }
      : { kind, song: { title, artist } };
  },
};

/** The names behind a link to another music service */
export const readMusicLink = async (text: string) => {
  const link = readLink(
    isShortLink(text) ? (await get(text.trim())).url : text,
  );
  return link && readers[link.service](link);
};
