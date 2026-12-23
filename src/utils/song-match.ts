// Finding a song in another service's catalog
export type Song = {
  title: string;
  artist: string;
  album?: string | null;
  seconds?: number;
};

// Without case, accents, punctuation and what stands in brackets
export const plain = (text: string) =>
  text
    .replace(/[([{].*?[)\]}]/g, ' ')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Whether two catalog entries are the same song: title, artist and length */
export const sameSong = (wanted: Song, found: Song) => {
  const title = plain(wanted.title);
  const artist = plain(wanted.artist);
  const other = plain(found.artist);
  if (!title || !artist || plain(found.title) !== title) return false;
  if (!other.includes(artist) && !artist.includes(other)) return false;
  return (
    !wanted.seconds ||
    !found.seconds ||
    Math.abs(wanted.seconds - found.seconds) <= 10
  );
};
