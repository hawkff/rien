import { test, expect } from '@playwright/test';

import { pickPage, pickSong } from './site-search';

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
                          navigationEndpoint: {
                            browseEndpoint: { browseId: videoId },
                          },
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

test('of songs with one name, the one with the right length is taken', () => {
  const song = { title: 'Get Lucky', artist: 'Daft Punk', seconds: 369 };
  const rows = answer(
    ['edit', 'Get Lucky', 'Daft Punk • Get Lucky • 4:08'],
    ['long', 'Get Lucky', 'Daft Punk • Random Access Memories • 6:09'],
  );
  expect(pickSong(rows, song)).toBe('long');
});

test('albums go by title and artist, artists by their name', () => {
  const albums = answer(
    ['wrong', 'After Hours', 'Album • Somebody • 2019'],
    ['right', 'After Hours (Deluxe)', 'Album • The Weeknd • 2020'],
  );
  expect(pickPage(albums, 'The Weeknd', 'After Hours')).toBe('right');
  expect(pickPage(albums, 'Nobody', 'After Hours')).toBeUndefined();
  const artists = answer(
    ['tribute', 'The Weeknd Tribute', 'Artist • 2K monthly audience'],
    ['real', 'The Weeknd', 'Artist • 200M monthly audience'],
  );
  expect(pickPage(artists, 'The Weeknd')).toBe('real');
});
