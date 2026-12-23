import { getJson } from './get-json';

import { lrcLines } from '../parsers/timed';
import { parseTtml } from '../parsers/ttml';

import type { LyricProvider, LyricResult, SearchSongInfo } from '../types';

type Answer = {
  data?: { song?: string; artist?: string; lyrics?: string };
};

// Lyrics that listeners timed for this very video
export class Unison implements LyricProvider {
  name = 'Unison';
  baseUrl = 'https://unison.boidu.dev';

  async search({
    videoId,
    title,
    artist,
    album,
    songDuration,
  }: SearchSongInfo): Promise<LyricResult | null> {
    const answer = await getJson<Answer>(`${this.baseUrl}/lyrics`, {
      v: videoId,
      song: title,
      artist,
      album,
      duration: Math.round(songDuration),
    });
    const { song = title, artist: by = artist, lyrics } = answer?.data ?? {};
    if (!lyrics) return null;
    const found = { title: song, artists: [by] };
    if (/<tt[\s>]/.test(lyrics)) {
      return { ...found, lines: parseTtml(lyrics) };
    }
    if (!/^\[\d+:\d+/m.test(lyrics)) return { ...found, lyrics };
    return { ...found, lines: lrcLines(lyrics) };
  }
}
