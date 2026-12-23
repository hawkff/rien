export type Loop = { start?: number; end?: number };

/** The loop after one more press at `time`: start, then end, then none */
export const nextLoop = ({ start, end }: Loop, time: number): Loop => {
  if (start === undefined || end !== undefined) {
    return end === undefined ? { start: time } : {};
  }
  // An end before the start, or right on it, starts over
  return time - start < 0.5 ? { start: time } : { start, end: time };
};
