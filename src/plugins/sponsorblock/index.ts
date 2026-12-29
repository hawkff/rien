import { net } from 'electron';
import is from 'electron-is';

import { t } from '@/i18n';
import { createPlugin } from '@/utils';

import { latestSegments, sortSegments } from './segments';
import { createSkips } from './skips';
import style from './style.css?inline';

import type { SkipSegment } from './types';
import type { GetPlayerResponse } from '@/types/get-player-response';
import type { MusicPlayer } from '@/types/music-player';

export default createPlugin({
  name: () => t('plugins.sponsorblock.name'),
  description: () => t('plugins.sponsorblock.description'),
  restartNeeded: true,
  stylesheets: [style],
  config: {
    enabled: false,
    apiURL: 'https://sponsor.ajay.app',
    categories: [
      'sponsor',
      'intro',
      'outro',
      'interaction',
      'selfpromo',
      'music_offtopic',
    ],
  },
  async backend({ getConfig, ipc }) {
    const fetchSegments = async (
      apiURL: string,
      categories: string[],
      videoId: string,
    ) => {
      const sponsorBlockURL = `${apiURL}/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${JSON.stringify(
        categories,
      )}`;
      // Through the app's network, so the request takes the app's proxy
      try {
        const resp = await net.fetch(sponsorBlockURL, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          redirect: 'follow',
        });
        // The video has no segments
        if (resp.status === 404) {
          return [];
        }
        if (resp.status !== 200) {
          throw new Error(`SponsorBlock answered ${resp.status}`);
        }

        const segments = (await resp.json()) as SkipSegment[];
        return sortSegments(segments.map((submission) => submission.segment));
      } catch (error) {
        if (is.dev()) {
          console.log('error on sponsorblock request:', error);
        }

        throw error;
      }
    };

    const config = await getConfig();

    const { apiURL, categories } = config;

    const onVideo = latestSegments(
      (videoId) => fetchSegments(apiURL, categories, videoId),
      (segments, videoId) => ipc.send('sponsorblock-skip', videoId, segments),
    );
    ipc.on('peard:video-src-changed', (data: GetPlayerResponse) => {
      const videoId = data?.videoDetails?.videoId;
      if (videoId) onVideo(videoId);
    });
  },
  renderer: {
    skips: createSkips(),
    start({ ipc }) {
      ipc.on('sponsorblock-skip', this.skips.receive);
    },
    onPlayerApiReady(api: MusicPlayer) {
      const video = document.querySelector('video');
      if (video) this.skips.attach(video, api, t('plugins.sponsorblock.undo'));
    },
    stop({ ipc }) {
      ipc.removeAllListeners('sponsorblock-skip');
      this.skips.stop();
    },
  },
});
