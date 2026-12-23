import { t } from '@/i18n';
import { createPlugin } from '@/utils';

import type { MusicPlayer } from '@/types/music-player';

let choose: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.original-audio.name'),
  description: () => t('plugins.original-audio.description'),
  restartNeeded: false,
  config: { enabled: false },
  renderer: {
    onPlayerApiReady(api: MusicPlayer) {
      choose = () => {
        const tracks = api.getAvailableAudioTracks?.() ?? [];
        if (tracks.length < 2) return;
        // A track's ID is its language and a kind: 4 is the original
        const original = tracks.find(({ id }) => id.endsWith('.4'));
        if (original && api.getAudioTrack?.()?.id !== original.id) {
          api.setAudioTrack?.(original);
        }
      };
      document.addEventListener('videodatachange', choose);
      choose();
    },
    stop() {
      if (choose) document.removeEventListener('videodatachange', choose);
    },
  },
});
