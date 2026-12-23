import { toLines } from './timed';

/** NetEase's words: "[line start,length](word start,length,0)word…" */
export const parseYrc = (yrc: string) =>
  toLines(
    yrc.split('\n').flatMap((row) => {
      const head = /^\[(\d+),(\d+)\](.*)$/.exec(row.trim());
      if (!head) return [];
      const words = Array.from(
        head[3].matchAll(/\((\d+),(\d+),\d+\)([^(]*(?:\((?!\d+,\d+,)[^(]*)*)/g),
        ([, start, length, text]) => ({
          timeInMs: Number(start),
          duration: Number(length),
          text,
        }),
      );
      return words.length
        ? [{ timeInMs: Number(head[1]), duration: Number(head[2]), words }]
        : [];
    }),
  );
