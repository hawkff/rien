import { getJson } from './get-json';

import { parseTtml } from '../parsers/ttml';

import type { LyricProvider, SearchSongInfo } from '../types';

export class BetterLyrics implements LyricProvider {
  name = 'BetterLyrics';
  baseUrl = 'https://lyrics-api.boidu.dev';

  async search({ title, artist, album, songDuration }: SearchSongInfo) {
    const answer = await getJson<{ ttml?: string }>(
      `${this.baseUrl}/getLyrics`,
      { s: title, a: artist, al: album, d: Math.round(songDuration) },
    );
    const lines = parseTtml(answer?.ttml ?? '');
    return lines.length ? { title, artists: [artist], lines } : null;
  }
}
