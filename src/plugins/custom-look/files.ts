import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const types: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** A picture or a font as a data URL; nothing for a file that is gone or of another kind */
export const readForPage = async (file: string) => {
  const type = types[extname(file).toLowerCase()];
  if (!type) return undefined;
  const data = await readFile(file).catch((): undefined => undefined);
  return data && `data:${type};base64,${data.toString('base64')}`;
};
