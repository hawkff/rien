/** The tags in a text with commas, each once whatever its case */
export const readTags = (text: string) => {
  const tags = new Map<string, string>();
  for (const part of text.split(',')) {
    const tag = part.trim();
    const key = tag.toLowerCase();
    if (tag && !tags.has(key)) tags.set(key, tag);
  }
  return [...tags.values()];
};

/** Whether a playlist's tags have this one, whatever its case */
export const hasTag = (own: string[] = [], tag: string) =>
  own.some((it) => it.toLowerCase() === tag.toLowerCase());

/** Every tag in use, in order */
export const allTags = (tags: Record<string, string[]>) =>
  readTags(Object.values(tags).flat().join(',')).sort((a, b) =>
    a.localeCompare(b),
  );
