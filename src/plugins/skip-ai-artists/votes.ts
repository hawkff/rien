// Votes of SoundProof's listeners on whether an artist is AI
export type Votes = Record<string, [ai: number, human: number]>;

export type AiLimits = { minVotes: number; minShare: number; never: string[] };

// Fewer votes than this never count, so they aren't kept
const fewest = 3;

export const artistKey = (name: string) =>
  name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

type Row = {
  name?: unknown;
  platform?: unknown;
  ai_votes?: unknown;
  human_votes?: unknown;
};

/** The artists worth keeping from SoundProof's daily list, by name */
export const readVotes = (list: unknown): Votes => {
  const parts: unknown[] = [list];
  if (list && typeof list === 'object') {
    parts.push(...(Object.values(list) as unknown[]));
  }
  const rows = parts.find((part): part is Row[] => Array.isArray(part));
  if (!rows) throw new Error('Not a list of artists');
  const votes: Votes = {};
  for (const row of rows) {
    const { name, platform, ai_votes: ai, human_votes: human } = row;
    if (typeof name !== 'string' || platform !== 'music') continue;
    if (typeof ai !== 'number' || typeof human !== 'number') continue;
    if (ai >= fewest) votes[artistKey(name)] = [ai, human];
  }
  return votes;
};

/** The share of AI votes, in percent, when the artist counts as AI */
export const aiShare = (
  votes: Votes,
  artist: string,
  { minVotes, minShare, never }: AiLimits,
) => {
  const key = artistKey(artist);
  if (!Object.hasOwn(votes, key)) return undefined;
  if (never.some((name) => artistKey(name) === key)) return undefined;
  const [ai, human] = votes[key];
  const share = Math.round((ai / (ai + human)) * 100);
  return ai + human >= minVotes && share >= minShare ? share : undefined;
};
