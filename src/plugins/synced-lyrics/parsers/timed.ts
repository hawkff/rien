import { LRC } from './lrc';

import type { LineLyrics, TimedWord } from '../types';

export type TimedLine = Pick<
  LineLyrics,
  'timeInMs' | 'duration' | 'words' | 'background' | 'second'
> & { text?: string };

// A pause this long gets a line of its own
const pause = 4000;

const label = (ms: number) => {
  const at = (unit: number, size: number, digits = 2) =>
    String(Math.floor(ms / unit) % size).padStart(digits, '0');
  return `${at(60_000, 1000)}:${at(1000, 60)}.${at(10, 100)}`;
};
export const textOf = (words: TimedWord[]) =>
  words
    .map(({ text }) => text)
    .join('')
    .trim();

/**
 * Lines for the list. A line lasts until the next one starts, or to its end
 * when a pause follows, which becomes an empty line.
 */
export const toLines = (timed: TimedLine[]): LineLyrics[] => {
  const sorted = [...timed].sort((a, b) => a.timeInMs - b.timeInMs);
  const lines: LineLyrics[] = [];
  const add = ({ words, background, ...line }: TimedLine) => {
    // Background words alone are the line
    const main = words ?? (line.text === undefined ? background : undefined);
    lines.push({
      ...line,
      ...(main && { words: main }),
      ...(background && main !== background && { background }),
      time: label(line.timeInMs),
      text: line.text ?? textOf(main ?? []),
      status: 'upcoming',
    });
  };
  if (sorted[0]?.timeInMs > 300) {
    add({ timeInMs: 0, duration: sorted[0].timeInMs, text: '' });
  }
  sorted.forEach((line, index) => {
    const next = sorted[index + 1]?.timeInMs ?? Infinity;
    const end = line.timeInMs + line.duration;
    const rests = next - end >= pause && next !== Infinity;
    add({
      ...line,
      duration: Math.max(rests ? end : next, end) - line.timeInMs,
    });
    if (rests) add({ timeInMs: end, duration: next - end, text: '' });
  });
  return lines;
};

/** The lines of LRC text. Its words have starts and no ends, so they are left out. */
export const lrcLines = (text: string) =>
  LRC.parse(text).lines.map(
    ({ time, timeInMs, duration, text: line }): LineLyrics => ({
      time,
      timeInMs,
      duration,
      text: line,
      status: 'upcoming',
    }),
  );
