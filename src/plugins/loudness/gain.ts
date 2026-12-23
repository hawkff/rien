export type LoudnessMode = 'original' | 'even';

// The level the site turns loud songs down to
export const siteTarget = -7;

/**
 * The gain on top of the player's own. The player turns a song down by its
 * `loudnessDb`, which is how far it is over the site's target, and leaves songs
 * under the target alone. `even` brings every song to `target`, in LUFS, but
 * raises none by more than `mostBoost` dB.
 */
export const loudnessGain = (
  mode: LoudnessMode,
  loudnessDb = 0,
  target = siteTarget,
  mostBoost = 12,
) => {
  const db =
    mode === 'original'
      ? Math.max(loudnessDb, 0)
      : Math.min(target - siteTarget - Math.min(loudnessDb, 0), mostBoost);
  return 10 ** (db / 20);
};
