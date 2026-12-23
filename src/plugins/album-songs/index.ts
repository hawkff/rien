import { t } from '@/i18n';
import { appStore } from '@/providers/player-bar';
import { swapSongs } from '@/providers/queue';
import { createPlugin } from '@/utils';

import { pickSong, type SearchAnswer } from './pick';

import type { MusicPlayerAppElement } from '@/types/music-player-app-element';

let stop: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.album-songs.name'),
  description: () => t('plugins.album-songs.description'),
  restartNeeded: false,
  config: { enabled: false },
  renderer: {
    onPlayerApiReady() {
      ({ stop } = swapSongs(async (item) => {
        const { playlistId, watchEndpointMusicSupportedConfigs: configs } =
          item.navigationEndpoint?.watchEndpoint ?? {};
        if (!playlistId?.startsWith('OLAK5uy_')) return undefined;
        // Items that hold both versions follow the page's mode
        const store = appStore();
        if (store?.getState().queue.playbackContentMode !== 'ATV_PREFERRED') {
          store?.dispatch({
            type: 'SET_PLAYBACK_CONTENT_MODE',
            payload: 'ATV_PREFERRED',
          });
        }
        const type = configs?.watchEndpointMusicConfig?.musicVideoType;
        if (type === 'MUSIC_VIDEO_TYPE_ATV') return undefined;
        const textOf = ({ runs }: { runs: { text: string }[] }) =>
          runs.map(({ text }) => text).join('');
        const artist = textOf(item.shortBylineText);
        // "Playing from", and the album
        const from = store?.getState().queue.header?.subtitle;
        const album = from && textOf(from);
        const song = {
          title: textOf(item.title),
          artist,
          album,
        };
        const answer = await document
          .querySelector<MusicPlayerAppElement>('ytmusic-app')
          ?.networkManager.fetch<SearchAnswer, object>('/search', {
            query: `${song.title.replace(/[([].*$/, '')} ${artist} ${album ?? ''}`,
            // The site's "Songs" filter
            params: 'EgWKAQIIAWoQEAkQBRADEAQQChAQEBUQEQ%3D%3D',
          });
        return answer && pickSong(answer, song);
      }));
    },
    stop() {
      stop?.();
    },
  },
});
