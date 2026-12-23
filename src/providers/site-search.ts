import { plain, sameSong, type Song } from '@/utils/song-match';

import type { MusicPlayerAppElement } from '@/types/music-player-app-element';

type Text = { text?: { runs?: { text: string }[] } };
export type SearchAnswer = {
  contents?: {
    tabbedSearchResultsRenderer?: {
      tabs?: {
        tabRenderer?: {
          content?: {
            sectionListRenderer?: {
              contents?: {
                musicShelfRenderer?: {
                  contents?: {
                    musicResponsiveListItemRenderer?: {
                      playlistItemData?: { videoId?: string };
                      navigationEndpoint?: {
                        browseEndpoint?: { browseId?: string };
                      };
                      flexColumns?: {
                        musicResponsiveListItemFlexColumnRenderer?: Text;
                      }[];
                    };
                  }[];
                };
              }[];
            };
          };
        };
      }[];
    };
  };
};

// The site's own filters
const filters = {
  song: 'EgWKAQIIAWoQEAkQBRADEAQQChAQEBUQEQ%3D%3D',
  album: 'EgWKAQIYAWoQEAkQBRADEAQQChAQEBUQEQ%3D%3D',
  artist: 'EgWKAQIgAWoQEAkQBRADEAQQChAQEBUQEQ%3D%3D',
};
const search = (query: string, kind: keyof typeof filters) =>
  document
    .querySelector<MusicPlayerAppElement>('ytmusic-app')
    ?.networkManager.fetch<SearchAnswer, object>('/search', {
      query,
      params: filters[kind],
    });

const rowsOf = (answer?: SearchAnswer) =>
  answer?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents
    ?.flatMap((it) => it.musicShelfRenderer?.contents ?? [])
    .map(({ musicResponsiveListItemRenderer: row }) => {
      const [title = '', byline = ''] = (row?.flexColumns ?? []).map((column) =>
        column.musicResponsiveListItemFlexColumnRenderer?.text?.runs
          ?.map(({ text }) => text)
          .join(''),
      );
      return {
        videoId: row?.playlistItemData?.videoId,
        browseId: row?.navigationEndpoint?.browseEndpoint?.browseId,
        title,
        details: byline.split(' • '),
      };
    }) ?? [];

/** "3:22" or "1:02:03" in seconds */
const secondsIn = (text = '') =>
  /^[\d:]+$/.test(text)
    ? text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
    : undefined;

/** The song among the search's results, the one on the same album first */
export const pickSong = (answer: SearchAnswer, song: Song) => {
  const rows = rowsOf(answer).filter(
    ({ videoId, title, details: [artist = '', ...rest] }) =>
      videoId &&
      sameSong(song, { title, artist, seconds: secondsIn(rest.at(-1)) }),
  );
  const album = plain(song.album ?? '');
  return (
    rows.find(({ details }) => plain(details[1] ?? '') === album) ?? rows[0]
  )?.videoId;
};

/** The page of an album, or of an artist when there is no title */
export const pickPage = (
  answer: SearchAnswer,
  artist: string,
  title?: string,
) =>
  rowsOf(answer).find(
    (row) =>
      row.browseId &&
      (title === undefined
        ? plain(row.title) === plain(artist)
        : // The kind comes first: "Album • The Weeknd • 2020"
          row.details
            .slice(1)
            .some((by) =>
              sameSong({ title, artist }, { title: row.title, artist: by }),
            )),
  )?.browseId;

/** The site's ID of a song that is named elsewhere */
export const findSongId = async (song: Song) => {
  const answer = await search(
    `${song.title.replace(/[([].*$/, '')} ${song.artist} ${song.album ?? ''}`,
    'song',
  );
  return answer && pickSong(answer, song);
};

export const findPage = async (artist: string, title?: string) => {
  const answer = await search(
    [title, artist].filter(Boolean).join(' '),
    title === undefined ? 'artist' : 'album',
  );
  return answer && pickPage(answer, artist, title);
};
