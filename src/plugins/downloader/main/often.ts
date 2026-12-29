import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { z } from 'zod';

export type OftenConfig = {
  enabled: boolean;
  // Plays before a song is downloaded
  plays: number;
  mostSongs: number;
  // Days without a play before a song is removed; 0 keeps them
  days: number;
};

const heard = z.looseObject({
  // When it was played, the latest last
  plays: z.array(z.number()),
  title: z.string().default(''),
  file: z.string().optional(),
  // A name collision is not a file the app may pin or remove.
  occupied: z.object({ path: z.string(), preset: z.string() }).optional(),
  pinned: z.boolean().optional(),
});
export const historySchema = z.record(z.string(), heard);
export type Heard = z.infer<typeof heard>;
export type History = z.infer<typeof historySchema>;

const day = 24 * 60 * 60 * 1000;
// Plays older than this don't count, and songs without newer ones are forgotten
const memory = 60 * day;

/** The history with one more play */
export const withPlay = (
  history: History,
  id: string,
  title: string,
  now: number,
): History => {
  const known = Object.entries(history).filter(
    ([, { file, plays }]) => file || (plays.at(-1) ?? 0) > now - memory,
  );
  const song = history[id];
  return {
    ...Object.fromEntries(known),
    [id]: {
      ...song,
      title,
      plays: [
        ...(song?.plays ?? []).filter((at) => at > now - memory),
        now,
      ].slice(-50),
    },
  };
};

// Two versions of a song can have one name, and so one file.
export const fileKey = (file: string) => {
  const path = resolve(file);
  return process.platform === 'win32' || process.platform === 'darwin'
    ? path.normalize('NFC').toLowerCase()
    : path;
};

const pinnedFiles = (history: History) => {
  const files = new Set<string>();
  for (const { file, pinned } of Object.values(history)) {
    if (pinned && file) files.add(fileKey(file));
  }
  return files;
};

/** Whether this song is to be downloaded now */
export const isDue = (
  history: History,
  id: string,
  config: OftenConfig,
  folder: string,
  preset: string,
) => {
  const song = history[id];
  return (
    !!song &&
    !song.file &&
    song.plays.length >= config.plays &&
    pinnedFiles(history).size < config.mostSongs &&
    !(
      song.occupied &&
      song.occupied.preset === preset &&
      dirname(song.occupied.path) === folder &&
      existsSync(song.occupied.path)
    )
  );
};

/**
 * The songs whose files go: those not played for long, then the ones played
 * longest ago while there are too many.
 */
export const toRemove = (
  history: History,
  { days, mostSongs }: OftenConfig,
  now: number,
) => {
  const pins = pinnedFiles(history);
  const available = mostSongs - pins.size;
  const last = (id: string) => history[id].plays.at(-1) ?? 0;
  const kept = Object.keys(history)
    .filter((id) => {
      const { file } = history[id];
      return file && !pins.has(fileKey(file));
    })
    .sort((a, b) => last(b) - last(a));
  return kept.filter(
    (id, index) =>
      index >= available || (days > 0 && last(id) < now - days * day),
  );
};
