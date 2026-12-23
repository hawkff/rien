export type LoudnessMode = 'original' | 'even';

// The most a quiet song is raised, in dB
const mostBoost = 12;

/**
 * The gain on top of the player's own. The player turns a song down by its
 * `loudnessDb` when it is louder than the site's target and leaves quiet ones.
 */
export const loudnessGain = (mode: LoudnessMode, loudnessDb = 0) => {
  const db =
    mode === 'original'
      ? Math.max(loudnessDb, 0)
      : Math.min(Math.max(-loudnessDb, 0), mostBoost);
  return 10 ** (db / 20);
};
