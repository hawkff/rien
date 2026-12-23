export type MusicLink = {
  service: 'spotify' | 'apple-music' | 'deezer' | 'tidal';
  kind: 'song' | 'album' | 'artist' | 'playlist';
  id: string;
  // Apple's store, which some of its playlists need
  country?: string;
};

const kinds: Record<string, MusicLink['kind']> = {
  track: 'song',
  song: 'song',
  album: 'album',
  artist: 'artist',
  playlist: 'playlist',
};

/** Links that only their service can lead on */
export const isShortLink = (text: string) =>
  /^https:\/\/(?:spotify\.link|link\.deezer\.com|deezer\.page\.link)\/\S+$/.test(
    text.trim(),
  );

/** What a link to another music service stands for */
export const readLink = (text: string): MusicLink | undefined => {
  const uri = /^spotify:(track|album|artist|playlist):(\w+)$/.exec(text.trim());
  if (uri) return { service: 'spotify', kind: kinds[uri[1]], id: uri[2] };
  // One link and nothing else: other text is for the page
  const url = /^https?:\/\/\S+$/.test(text.trim())
    ? URL.parse(text.trim())
    : null;
  if (!url) return undefined;
  const path = url.pathname.split('/').filter(Boolean);
  const at = path.findIndex((part) => part in kinds);
  if (at < 0) return undefined;
  const kind = kinds[path[at]];
  const last = path.at(-1) ?? '';
  switch (url.hostname.replace(/^(www|listen|play|embed|geo)\./, '')) {
    case 'open.spotify.com':
      return /^\w{22}$/.test(path[at + 1])
        ? { service: 'spotify', kind, id: path[at + 1] }
        : undefined;
    case 'deezer.com':
      return /^\d+$/.test(path[at + 1])
        ? { service: 'deezer', kind, id: path[at + 1] }
        : undefined;
    case 'tidal.com': {
      // An album's song: /album/1/track/2
      const song = path.indexOf('track');
      const place = song < 0 ? at : song;
      const id = path[place + 1];
      return /^[\w-]+$/.test(id ?? '')
        ? { service: 'tidal', kind: kinds[path[place]], id }
        : undefined;
    }
    case 'music.apple.com': {
      const country = at > 0 && path[0].length === 2 ? path[0] : 'us';
      const song = url.searchParams.get('i');
      if (kind === 'album' && song && /^\d+$/.test(song)) {
        return { service: 'apple-music', kind: 'song', id: song, country };
      }
      return /^(\d+|pl\.[\w-]+)$/.test(last)
        ? { service: 'apple-music', kind, id: last, country }
        : undefined;
    }
  }
  return undefined;
};
