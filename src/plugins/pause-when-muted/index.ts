import { t } from '@/i18n';
import { createPlugin } from '@/utils';

import type { MusicPlayer } from '@/types/music-player';

let remove: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.pause-when-muted.name'),
  description: () => t('plugins.pause-when-muted.description'),
  restartNeeded: false,
  config: { enabled: false },
  renderer: {
    onPlayerApiReady(api: MusicPlayer) {
      const video = document.querySelector('video');
      if (!video) return;
      let paused = false;
      const check = () => {
        const silent = api.isMuted() || api.getVolume() === 0;
        if (silent && !video.paused) {
          paused = true;
          api.pauseVideo();
        } else if (!silent && paused) {
          paused = false;
          api.playVideo();
        }
      };
      // Played by the listener meanwhile: the sound coming back changes nothing
      const forget = () => {
        paused = false;
      };
      video.addEventListener('volumechange', check);
      video.addEventListener('play', forget);
      check();
      remove = () => {
        video.removeEventListener('volumechange', check);
        video.removeEventListener('play', forget);
      };
    },
    stop() {
      remove?.();
    },
  },
});
