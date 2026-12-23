import { test, expect } from '@playwright/test';

import { parseTtml } from './ttml';

const ttml = (body: string) =>
  `<tt xmlns="http://www.w3.org/ns/ttml"><head><metadata><ttm:agent type="person" xml:id="v1"/></metadata></head><body dur="1:00"><div>${body}</div></body></tt>`;
const word = (begin: string, end: string, text: string) =>
  `<span begin="${begin}" end="${end}">${text}</span>`;

test('words keep their times and the spaces between them', () => {
  const lines = parseTtml(
    ttml(
      `<p begin="0.2" end="1:02.5" ttm:agent="v1">${word('0.2', '0.5', 'I&apos;ve')} ${word('0.5', '1:01', 'a')}${word('1:01', '1:02.5', 'round')}</p>`,
    ),
  );
  expect(lines).toHaveLength(1);
  expect(lines[0].text).toBe("I've around");
  expect(lines[0].words).toEqual([
    { timeInMs: 200, duration: 300, text: "I've " },
    { timeInMs: 500, duration: 60_500, text: 'a' },
    { timeInMs: 61_000, duration: 1500, text: 'round' },
  ]);
});

test('background words, the other singer and translations are told apart', () => {
  const [first, second, third] = parseTtml(
    ttml(
      `<p begin="0" end="2" ttm:agent="v1">${word('0', '1', 'All')} <span ttm:role="x-bg">${word('1', '2', '(All)')}</span><span ttm:role="x-translation" xml:lang="de">Alles</span></p>` +
        `<p begin="2" end="3" ttm:agent="v2">${word('2', '3', 'You')}</p><p begin="3" end="4" ttm:agent="v1">Plain &amp; whole</p>`,
    ),
  );
  expect([first.text, first.background?.[0].text, first.second]).toEqual([
    'All',
    '(All)',
    undefined,
  ]);
  expect(second.second).toBe(true);
  expect([third.text, third.words]).toEqual(['Plain & whole', undefined]);
});

test('words without a time, and background words alone, are kept', () => {
  const [mixed, behind] = parseTtml(
    ttml(
      `<p begin="0" end="2">Hello ${word('1', '2', 'world')}</p><p begin="2" end="3"><span ttm:role="x-bg">${word('2', '3', '(Ooh)')}</span></p>`,
    ),
  );
  expect([mixed.text, mixed.words?.length]).toEqual(['Hello world', 2]);
  expect([behind.text, behind.words?.length, behind.background]).toEqual([
    '(Ooh)',
    1,
    undefined,
  ]);
});

test('a line lasts to the next one, and a long pause gets its own', () => {
  const lines = parseTtml(
    ttml(
      '<p begin="5" end="6">One</p><p begin="7" end="8">Two</p><p begin="20" end="21">Three</p>',
    ),
  );
  expect(
    lines.map(({ text, timeInMs, duration }) => [text, timeInMs, duration]),
  ).toEqual([
    ['', 0, 5000],
    ['One', 5000, 2000],
    ['Two', 7000, 1000],
    ['', 8000, 12_000],
    ['Three', 20_000, Infinity],
  ]);
});
