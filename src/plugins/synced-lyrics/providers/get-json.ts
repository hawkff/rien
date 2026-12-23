import { netFetch } from '../renderer';

/** The answer, or null where the service has no lyrics for the song */
export const getJson = async <T>(
  address: string,
  query: Record<string, string | number | null | undefined>,
) => {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value) search.set(name, String(value));
  }
  const [status, text] = await netFetch(`${address}?${search.toString()}`);
  // Better Lyrics answers 401 for songs that it doesn't have yet
  if (status === 404 || status === 401) return null;
  if (status !== 200) throw new Error(`bad HTTPStatus(${status})`);
  return JSON.parse(text) as T;
};
