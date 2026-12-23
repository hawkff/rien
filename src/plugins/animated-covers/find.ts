import { net } from 'electron';

import { plain, sameSong, type Song } from '@/utils/song-match';

import { pickStream, streamFile } from './hls';

const get = async (url: string) => {
  const response = await net.fetch(url, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response;
};

/**
 * The video that Apple Music shows in place of the song's cover, if it has one.
 * The album's public page names it.
 */
export const findAnimatedCover = async (song: Song) => {
  const search = new URLSearchParams({
    term: `${song.artist} ${song.title}`,
    entity: 'song',
    limit: '15',
  });
  const { results } = (await (
    await get(`https://itunes.apple.com/search?${search.toString()}`)
  ).json()) as {
    results: {
      trackName: string;
      artistName: string;
      collectionName?: string;
      collectionViewUrl?: string;
    }[];
  };
  const matches = results.filter((it) =>
    sameSong(
      { title: song.title, artist: song.artist },
      { title: it.trackName, artist: it.artistName },
    ),
  );
  // Only the song's own album: a single or a compilation has another cover.
  // Apple adds "- Single" and "- EP" to names.
  const albumOf = (name?: string | null) =>
    plain(name ?? '').replace(/ (single|ep)$/, '');
  const album = albumOf(song.album);
  const found = album
    ? matches.find((it) => albumOf(it.collectionName) === album)
    : matches[0];
  if (!found?.collectionViewUrl) return undefined;

  const page = await (await get(found.collectionViewUrl)).text();
  const masters = new Set(
    page.match(/https:\/\/mvod\.itunes\.apple\.com\/[^"\\\s]+?\.m3u8/g),
  );
  for (const master of masters) {
    const stream = pickStream(await (await get(master)).text(), master);
    if (stream) return streamFile(await (await get(stream)).text(), stream);
  }
  return undefined;
};
