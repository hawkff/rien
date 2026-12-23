import Color from 'color';
import { FastAverageColor } from 'fast-average-color';

import type { MusicPlayer } from '@/types/music-player';

const covers = (api: MusicPlayer) =>
  api.getPlayerResponse()?.videoDetails?.thumbnail?.thumbnails ?? [];

/** The largest picture of the song that plays */
export const coverUrl = (api: MusicPlayer) => covers(api).at(-1)?.url;

/** A picture's average color as "r, g, b", dark enough for white text */
export const averageColor = async (url: string) => {
  const average = await new FastAverageColor()
    .getColorAsync(url)
    .catch((): undefined => undefined);
  if (!average) return undefined;
  let color = Color(average.hex).darken(0.15);
  while (color.luminosity() > 0.2) color = color.darken(0.05);
  return color.rgb().round().array().join(', ');
};

/** The cover's color; nothing when the next song started while it loaded */
export const albumColor = async (api: MusicPlayer) => {
  const url = covers(api)[0]?.url;
  if (!url) return undefined;
  const color = await averageColor(url);
  return covers(api)[0]?.url === url ? color : undefined;
};
