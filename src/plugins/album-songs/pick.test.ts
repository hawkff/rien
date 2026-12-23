import { test, expect } from '@playwright/test';

import { pickSong } from './pick';

const answer = (...rows: [string, string, string][]) => ({
  contents: {
    tabbedSearchResultsRenderer: {
      tabs: [
        {
          tabRenderer: {
            content: {
              sectionListRenderer: {
                contents: [
                  {
                    musicShelfRenderer: {
                      contents: rows.map(([videoId, title, byline]) => ({
                        musicResponsiveListItemRenderer: {
                          playlistItemData: { videoId },
                          flexColumns: [title, byline].map((text) => ({
                            musicResponsiveListItemFlexColumnRenderer: {
                              text: { runs: [{ text }] },
                            },
                          })),
                        },
                      })),
                    },
                  },
                ],
              },
            },
          },
        },
      ],
    },
  },
});

test('a video finds its song, on the same album if it is there', () => {
  const song = {
    title: 'Blinding Lights (Official Video)',
    artist: 'The Weeknd',
    album: 'After Hours',
  };
  const single: [string, string, string] = [
    'single',
    'Blinding Lights',
    'The Weeknd • Blinding Lights • 3:22',
  ];
  const cover: [string, string, string] = [
    'cover',
    'Blinding Lights',
    'Somebody Else • After Hours • 3:20',
  ];
  expect(
    pickSong(
      answer(cover, single, [
        'album',
        'Blinding Lights',
        'The Weeknd • After Hours • 3:20',
      ]),
      song,
    ),
  ).toBe('album');
  expect(pickSong(answer(cover, single), song)).toBe('single');
  expect(pickSong(answer(cover), song)).toBeUndefined();
  expect(pickSong({}, song)).toBeUndefined();
});
