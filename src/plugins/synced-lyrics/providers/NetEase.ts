import { sameSong } from '@/utils/song-match';

import { getJson } from './get-json';

import { lrcLines } from '../parsers/timed';
import { parseYrc } from '../parsers/yrc';

import type { LyricProvider, LyricResult, SearchSongInfo } from '../types';

type Search = {
  result?: {
    songs?: {
      id: number;
      name: string;
      duration: number;
      artists: { name: string }[];
    }[];
  };
};
type Lyrics = Record<'lrc' | 'yrc', { lyric?: string } | undefined>;

export class NetEase implements LyricProvider {
  name = 'NetEase';
  baseUrl = 'https://music.163.com';

  async search({
    title,
    alternativeTitle,
    artist,
    songDuration,
  }: SearchSongInfo): Promise<LyricResult | null> {
    const found = await getJson<Search>(`${this.baseUrl}/api/search/get`, {
      s: `${title} ${artist}`,
      type: 1,
      limit: 10,
    });
    const song = found?.result?.songs?.find((it) =>
      [title, alternativeTitle].some(
        (name) =>
          name &&
          sameSong(
            { title: name, artist, seconds: songDuration },
            {
              title: it.name,
              artist: it.artists.map((by) => by.name).join(', '),
              seconds: it.duration / 1000,
            },
          ),
      ),
    );
    if (!song) return null;
    const answer = await getJson<Lyrics>(`${this.baseUrl}/api/song/lyric/v1`, {
      id: song.id,
      lv: '0',
      yv: '0',
      tv: '0',
      rv: '0',
    });
    const words = parseYrc(answer?.yrc?.lyric ?? '');
    const lines = words.length ? words : lrcLines(answer?.lrc?.lyric ?? '');
    if (!lines.length) return null;
    return {
      title: song.name,
      artists: song.artists.map((by) => by.name),
      lines,
    };
  }
}
