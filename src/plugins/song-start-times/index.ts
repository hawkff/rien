import { t } from '@/i18n';
import { addMenuItem, clock, showToast } from '@/plugins/utils/renderer';
import { isPlayerMenu } from '@/plugins/utils/renderer/check';
import { createPlugin } from '@/utils';

import type { MusicPlayer } from '@/types/music-player';

export type SongStartTimesConfig = {
  enabled: boolean;
  // Seconds by video ID; null where one was removed
  times: Record<string, number | null>;
};

export default createPlugin({
  name: () => t('plugins.song-start-times.name'),
  description: () => t('plugins.song-start-times.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, times: {} } as SongStartTimesConfig,
  renderer: {
    cleanup: [] as (() => void)[],
    async onPlayerApiReady(api: MusicPlayer, { getConfig, setConfig }) {
      const video = document.querySelector('video');
      if (!video) return;
      const { times } = await getConfig();
      const song = () => api.getVideoData()?.video_id;
      const adPlays = () =>
        !!document.querySelector('#movie_player.ad-showing');
      // The song whose start is behind it, and the last second heard
      let started: string | undefined;
      let last = 0;
      const jump = () => {
        const id = song();
        if (!id || adPlays()) return;
        const now = video.currentTime;
        // Repeat plays the song anew without loading it
        if (now < 1 && last > video.duration - 3) started = undefined;
        last = now;
        if (started === id || now === 0) return;
        started = id;
        const start = times[id];
        // A song opened at a later second stays there
        if (start && now < start && now < 5) video.currentTime = start;
      };
      const onSong = ({ detail }: CustomEvent<{ name: string }>) => {
        if (detail.name === 'dataloaded') started = undefined;
      };
      video.addEventListener('timeupdate', jump);
      document.addEventListener('videodatachange', onSong);
      this.cleanup = [
        () => video.removeEventListener('timeupdate', jump),
        () => document.removeEventListener('videodatachange', onSong),
        addMenuItem(
          'M6 5h2v14H6zm4 7 9-7v14z',
          (menu) => {
            const id = song();
            if (!isPlayerMenu(menu) || !id) return undefined;
            const start = times[id];
            // A song starts at 0:00 by itself
            if (!start && video.currentTime < 1) return undefined;
            return start
              ? t('plugins.song-start-times.menu.remove', {
                  time: clock(start),
                })
              : t('plugins.song-start-times.menu.set', {
                  time: clock(video.currentTime),
                });
          },
          () => {
            const id = song();
            if (!id) return;
            const start = times[id] ? null : Math.floor(video.currentTime);
            times[id] = start;
            setConfig({ times });
            showToast(
              start
                ? t('plugins.song-start-times.toast.set', {
                    time: clock(start),
                  })
                : t('plugins.song-start-times.toast.removed'),
            );
          },
        ),
      ];
    },
    stop() {
      for (const clean of this.cleanup) clean();
      this.cleanup = [];
    },
  },
});
