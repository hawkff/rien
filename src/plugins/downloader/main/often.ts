export type OftenConfig = {
  enabled: boolean;
  // Plays before a song is downloaded
  plays: number;
  mostSongs: number;
  // Days without a play before a song is removed; 0 keeps them
  days: number;
};

export type Heard = {
  // When it was played, the latest last
  plays: number[];
  title: string;
  // The file made for it
  file?: string;
};
export type History = Record<string, Heard>;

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

/** Whether this song is to be downloaded now */
export const isDue = (history: History, id: string, config: OftenConfig) => {
  const song = history[id];
  return !!song && !song.file && song.plays.length >= config.plays;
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
  const last = (id: string) => history[id].plays.at(-1) ?? 0;
  const kept = Object.keys(history)
    .filter((id) => history[id].file)
    .sort((a, b) => last(b) - last(a));
  return kept.filter(
    (id, index) =>
      index >= mostSongs || (days > 0 && last(id) < now - days * day),
  );
};
