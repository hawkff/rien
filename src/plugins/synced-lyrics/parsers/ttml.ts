import { textOf, type TimedLine, toLines } from './timed';

import type { TimedWord } from '../types';

// "1:02.345", "62.345s" or "00:01:02.345"
const ms = (time?: string) =>
  time === undefined
    ? undefined
    : Math.round(
        time
          .replace(/s$/, '')
          .split(':')
          .reduce((sum, part) => sum * 60 + Number(part), 0) * 1000,
      );

const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
const decode = (text: string) =>
  text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex || dec
      ? String.fromCodePoint(parseInt((hex ?? dec) as string, hex ? 16 : 10))
      : (entities[name as string] ?? all),
  );

/** Apple's lyrics format: `p` is a line, a `span` with times is a word */
export const parseTtml = (ttml: string) => {
  const lines: TimedLine[] = [];
  const agents: string[] = [];
  type Open = { tag: string; begin?: number; end?: number; role?: string };
  const open: Open[] = [];
  let line:
    | (TimedLine & { words: TimedWord[]; background: TimedWord[] })
    | undefined;
  const body = ttml.slice(Math.max(ttml.search(/<body[\s>]/), 0));
  for (const [, close, tag, attributes, single, text] of body.matchAll(
    /<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g,
  )) {
    if (text !== undefined) {
      if (!line) continue;
      const roles = open.map(({ role }) => role);
      // Translations and readings that some files carry
      if (roles.some((role) => role && role !== 'x-bg')) continue;
      const words = roles.includes('x-bg') ? line.background : line.words;
      const span = open.at(-1);
      const decoded = decode(text);
      if (
        span?.tag === 'span' &&
        span.begin !== undefined &&
        span.end !== undefined &&
        !(span.role && !decoded.trim())
      ) {
        words.push({
          timeInMs: span.begin,
          duration: span.end - span.begin,
          text: decoded,
        });
      } else if (decoded.trim()) {
        // Without a time of its own: right after the word before it
        const last = words.at(-1);
        words.push({
          timeInMs: last ? last.timeInMs + last.duration : line.timeInMs,
          duration: 0,
          text: decoded.replace(/\s+/g, ' '),
        });
      } else if (words.length) words[words.length - 1].text += ' ';
      continue;
    }
    if (close) {
      open.pop();
      if (tag === 'p' && line) {
        const { words, background, ...rest } = line;
        const timed = words.some(({ duration }) => duration > 0);
        if (words.length || background.length) {
          lines.push({
            ...rest,
            words: timed ? words : undefined,
            background: background.length ? background : undefined,
            text: words.length && !timed ? textOf(words) : undefined,
          });
        }
        line = undefined;
      }
      continue;
    }
    if (single) continue;
    const value = (name: string) =>
      new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`).exec(
        attributes,
      )?.[1];
    const begin = ms(value('begin'));
    const end = ms(value('end'));
    open.push({ tag, begin, end, role: value('ttm:role') });
    if (tag === 'p' && begin !== undefined && end !== undefined) {
      const agent = value('ttm:agent');
      if (agent && !agents.includes(agent)) agents.push(agent);
      line = {
        timeInMs: begin,
        duration: end - begin,
        words: [],
        background: [],
        ...(agent && agents.indexOf(agent) === 1 && { second: true }),
      };
    }
  }
  return toLines(lines);
};
