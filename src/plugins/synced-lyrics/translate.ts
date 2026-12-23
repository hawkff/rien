import { net } from 'electron';

import { inParts } from './parts';

type Answer = [[translated: string | null][]];

/** The lines in another language, or null when they are in it already */
export const translate = async (lines: string[], to: string) => {
  const translated: string[] = [];
  for (const part of inParts(lines)) {
    const response = await net.fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=${encodeURIComponent(to)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ q: part.join('\n') }).toString(),
        credentials: 'omit',
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) throw new Error(`Google answered ${response.status}`);
    const [pieces] = (await response.json()) as Answer;
    const result = pieces
      .map(([text]) => text ?? '')
      .join('')
      .split('\n');
    // Without a line for each line, none would be sure to fit
    if (result.length !== part.length) return null;
    translated.push(...result);
  }
  // The lyrics are in that language already
  return translated.every((line, index) => line.trim() === lines[index].trim())
    ? null
    : translated;
};
