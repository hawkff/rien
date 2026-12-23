import * as z from 'zod';

import type { LyricResult } from '../types';

export enum ProviderNames {
  YTMusic = 'YTMusic',
  LRCLib = 'LRCLib',
  LyricsGenius = 'LyricsGenius',
  // Equal ones go in this order: Better Lyrics tells the voices of a duet apart
  BetterLyrics = 'BetterLyrics',
  Unison = 'Unison',
  LyricsPlus = 'LyricsPlus',
  NetEase = 'NetEase',
}

export const ProviderNameSchema = z.enum(ProviderNames);
export type ProviderName = z.infer<typeof ProviderNameSchema>;
export const providerNames = ProviderNameSchema.options;

// Asked only for word-by-word lyrics: they learn what plays
const forWords: ProviderName[] = [
  ProviderNames.BetterLyrics,
  ProviderNames.Unison,
  ProviderNames.LyricsPlus,
  ProviderNames.NetEase,
];
export const providersFor = (wordSync = false) =>
  wordSync
    ? providerNames
    : providerNames.filter((name) => !forWords.includes(name));

export type ProviderState = {
  state: 'fetching' | 'done' | 'error';
  data: LyricResult | null;
  error: Error | null;
};
