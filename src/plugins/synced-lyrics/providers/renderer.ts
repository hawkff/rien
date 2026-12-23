import { BetterLyrics } from './BetterLyrics';
import { ProviderNames } from './index';
import { LRCLib } from './LRCLib';
import { LyricsGenius } from './LyricsGenius';
import { LyricsPlus } from './LyricsPlus';
import { NetEase } from './NetEase';
import { Unison } from './Unison';
import { YTMusic } from './YTMusic';

import type { LyricProvider } from '../types';

export const providers: Record<ProviderNames, LyricProvider> = {
  [ProviderNames.YTMusic]: new YTMusic(),
  [ProviderNames.LRCLib]: new LRCLib(),
  [ProviderNames.LyricsGenius]: new LyricsGenius(),
  [ProviderNames.LyricsPlus]: new LyricsPlus(),
  [ProviderNames.BetterLyrics]: new BetterLyrics(),
  [ProviderNames.Unison]: new Unison(),
  [ProviderNames.NetEase]: new NetEase(),
};
