import { getJson } from './get-json';

import { type TimedLine, toLines } from '../parsers/timed';

import type { LyricProvider, SearchSongInfo } from '../types';

type Word = {
  time: number;
  duration: number;
  text: string;
  isBackground?: boolean;
};
type Answer = {
  type?: 'Word' | 'Line' | 'Syllable' | 'None';
  metadata?: { title?: string; artist?: string };
  lyrics?: {
    time: number;
    duration: number;
    text: string;
    syllabus?: Word[];
    element?: { singer?: string };
  }[];
};

// Gathers the lyrics of Apple Music, QQ Music, Deezer and Musixmatch
export class LyricsPlus implements LyricProvider {
  name = 'LyricsPlus';
  baseUrl = 'https://lyricsplus.binimum.org';

  async search({ title, artist, album, songDuration }: SearchSongInfo) {
    const answer = await getJson<Answer>(`${this.baseUrl}/v2/lyrics/get`, {
      title,
      artist,
      album,
      duration: Math.round(songDuration),
    });
    if (!answer?.lyrics?.length) return null;
    const singers = [
      ...new Set(answer.lyrics.flatMap(({ element }) => element?.singer ?? [])),
    ];
    const lines = answer.lyrics.map(
      ({ time, duration, text, syllabus = [], element }): TimedLine => {
        const words = (background: boolean) => {
          const found = syllabus
            .filter((word) => Boolean(word.isBackground) === background)
            .map((word) => ({
              timeInMs: word.time,
              duration: word.duration,
              text: word.text,
            }));
          return found.length ? found : undefined;
        };
        return {
          timeInMs: time,
          duration,
          text: words(true) ? undefined : text.trim(),
          words: words(false),
          background: words(true),
          second: singers.indexOf(element?.singer ?? '') === 1,
        };
      },
    );
    return {
      title: answer.metadata?.title ?? title,
      artists: [answer.metadata?.artist ?? artist],
      lines: toLines(lines),
    };
  }
}
