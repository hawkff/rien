import { plain, sameSong, type Song } from '@/utils/song-match';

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

/** The song among the search's results, the one on the same album first */
export const pickSong = (answer: SearchAnswer, song: Song) => {
  const rows =
    answer.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents
      ?.flatMap((it) => it.musicShelfRenderer?.contents ?? [])
      .map(({ musicResponsiveListItemRenderer: row }) => {
        const [title, byline] = (row?.flexColumns ?? []).map((column) =>
          column.musicResponsiveListItemFlexColumnRenderer?.text?.runs
            ?.map(({ text }) => text)
            .join(''),
        );
        const [artist, album] = byline?.split(' • ') ?? [];
        return {
          id: row?.playlistItemData?.videoId,
          title: title ?? '',
          artist: artist ?? '',
          album,
        };
      })
      .filter((it) => it.id && sameSong(song, it)) ?? [];
  const album = plain(song.album ?? '');
  return (rows.find((it) => plain(it.album ?? '') === album) ?? rows[0])?.id;
};
