import { t } from '@/i18n';
import { appStore } from '@/providers/player-bar';
import { onStoreAction, songOf } from '@/providers/queue';
import { createPlugin } from '@/utils';

let restore: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.stay-on-dislike.name'),
  description: () => t('plugins.stay-on-dislike.description'),
  restartNeeded: false,
  config: { enabled: false },
  renderer: {
    onPlayerApiReady() {
      const store = appStore();
      if (!store) return;
      // The queue moves on by itself once the store has the dislike of the song
      // that plays: that one step is left out
      let until = 0;
      restore = onStoreAction(({ type, payload }) => {
        if (type === 'SET_VIDEO_LIKE_STATUS') {
          const { id, status } = payload as { id?: string; status?: string };
          const playing = store
            .getState()
            .queue.items.find((item) => songOf(item)?.selected);
          if (status === 'DISLIKE' && id && songOf(playing)?.videoId === id) {
            until = Date.now() + 1000;
          }
        } else if (type === 'SET_INDEX' && Date.now() < until) {
          until = 0;
          return false;
        }
        return undefined;
      });
    },
    stop() {
      restore?.();
    },
  },
});
