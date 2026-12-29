import type { ProviderName } from './providers';
import type { SongInfo } from '@/providers/song-info';

export type SyncedLyricsPluginConfig = {
  enabled: boolean;
  preferredProvider?: ProviderName;
  preciseTiming: boolean;
  showTimeCodes: boolean;
  defaultTextString: string | string[];
  showLyricsEvenIfInexact: boolean;
  lineEffect: LineEffect;
  romanization: boolean;
  // Asks the providers that time each word, and lights the words up
  wordSync: boolean;
  wordEffect: WordEffect;
  // The language to translate to; empty for none
  translateTo: string;
  // Positive when the lyrics come too late
  offsetMs: number;
  outputOffsetsMs?: Record<string, number>;
  textSize: number;
  convertChineseCharacter?:
    | 'simplifiedToTraditional'
    | 'traditionalToSimplified'
    | 'disabled';
};

export type LineLyricsStatus = 'previous' | 'current' | 'upcoming';

export type LineLyrics = {
  time: string;
  timeInMs: number;
  duration: number;

  text: string;
  status: LineLyricsStatus;

  words?: TimedWord[];
  // What is sung behind the line
  background?: TimedWord[];
  // Sung by the other voice of a duet
  second?: boolean;
};

export type TimedWord = { timeInMs: number; duration: number; text: string };
export type WordEffect = 'sweep' | 'word' | 'only';

export type LineEffect = 'fancy' | 'scale' | 'offset' | 'focus';

// The lyrics shown for the current song, as the API server gives them
export type CurrentLyrics = {
  provider: string;
  title: string;
  artists: string[];
  lines: { timeMs: number; durationMs: number | null; text: string }[] | null;
  plain: string | null;
};

export interface LyricResult {
  title: string;
  artists: string[];

  lyrics?: string;
  lines?: LineLyrics[];
}

// prettier-ignore
export type SearchSongInfo = Pick<SongInfo, 'title' | 'alternativeTitle' | 'artist' | 'album' | 'songDuration' | 'videoId' | 'tags'>;

export interface LyricProvider {
  name: string;
  baseUrl: string;

  search(songInfo: SearchSongInfo): Promise<LyricResult | null>;
}
