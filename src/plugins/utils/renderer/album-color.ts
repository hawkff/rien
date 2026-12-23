import Color from 'color';
import { FastAverageColor } from 'fast-average-color';

import type { MusicPlayer } from '@/types/music-player';

const covers = (api: MusicPlayer) =>
  api.getPlayerResponse()?.videoDetails?.thumbnail?.thumbnails ?? [];

/** The largest picture of the song that plays */
export const coverUrl = (api: MusicPlayer) => covers(api).at(-1)?.url;

/**
 * The cover's average color as "r, g, b", dark enough for white text. Nothing
 * when the next song started while the cover loaded.
 */
export const albumColor = async (api: MusicPlayer) => {
  const url = covers(api)[0]?.url;
  if (!url) return undefined;
  const average = await new FastAverageColor()
    .getColorAsync(url)
    .catch((): undefined => undefined);
  if (!average || covers(api)[0]?.url !== url) return undefined;
  let color = Color(average.hex).darken(0.15);
  while (color.luminosity() > 0.2) color = color.darken(0.05);
  return color.rgb().round().array().join(', ');
};
