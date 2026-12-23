import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { app, net } from 'electron';

import { LoggerPrefix } from '@/utils';

import { readVotes, type Votes } from './votes';

// SoundProof's own daily list, under the Open Database License. The songs you
// play are never sent anywhere.
const list =
  'https://raw.githubusercontent.com/NuclearBlox/SoundProof-Dumps/HEAD/data/artists.json';
const day = 24 * 60 * 60 * 1000;

let votes: Votes = {};
export const knownVotes = () => votes;

/** Reads the list kept from today, or gets a new one */
export const load = async (): Promise<void> => {
  const file = join(app.getPath('userData'), 'ai-artists.json');
  const saved = await readFile(file, 'utf8')
    .then((text) => JSON.parse(text) as { from: number; votes: Votes })
    .catch(() => undefined);
  if (saved) votes = saved.votes;
  if (saved && Date.now() - saved.from < day) return;
  try {
    const response = await net.fetch(list);
    if (!response.ok) throw new Error(`It answered ${response.status}`);
    votes = readVotes(await response.json());
    await writeFile(file, JSON.stringify({ from: Date.now(), votes }));
  } catch (error) {
    console.warn(LoggerPrefix, 'Could not get the AI artists:', error);
  }
};
