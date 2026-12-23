import { t } from '@/i18n';
import { appStore } from '@/providers/player-bar';
import { onStoreAction, originalOf, songOf } from '@/providers/queue';
import { createPlugin } from '@/utils';

import type { RepeatMode } from '@/types/datahost-get-state';
import type { QueueElement } from '@/types/queue';

export type RememberModesConfig = {
  enabled: boolean;
  repeat: boolean;
  shuffle: boolean;
  // Shuffle leaves out the songs of an album that played already
  unplayedOnly: boolean;
  repeatMode: RepeatMode;
  shuffled: boolean;
};

let config: RememberModesConfig | undefined;
// This start's own: a stop while it waits for the settings ends it
let run: object | undefined;
let removeListeners: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.remember-modes.name'),
  description: () => t('plugins.remember-modes.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    repeat: true,
    shuffle: true,
    unplayedOnly: false,
    repeatMode: 'NONE',
    shuffled: false,
  } as RememberModesConfig,
  menu: async ({ getConfig, setConfig }) => {
    const saved = await getConfig();
    return (['repeat', 'shuffle', 'unplayedOnly'] as const).map((key) => ({
      label: t(`plugins.remember-modes.menu.${key}`),
      type: 'checkbox',
      checked: saved[key],
      click({ checked }) {
        setConfig({ [key]: checked });
      },
    }));
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig, setConfig }) {
      const store = appStore();
      if (!store) return;
      const own = {};
      run = own;
      const saved = await getConfig();
      if (run !== own) return;
      config = saved;
      const state = () => store.getState().queue;
      const played = new Set<string>();
      const video = document.querySelector('video');
      const onTime = () => {
        // Heard for half a minute, or to its middle if it is shorter
        const id = songOf(
          state().items.find((item) => songOf(item)?.selected),
        )?.videoId;
        if (!id || !video) return;
        if (video.currentTime <= Math.min(30, video.duration / 2)) return;
        played.add(id).add(originalOf(id) ?? id);
      };
      video?.addEventListener('timeupdate', onTime);

      const dropPlayed = () => {
        const { items } = state();
        const playing = items.findIndex((item) => songOf(item)?.selected);
        // Not only the song that plays: one put in has no album of its own
        const isAlbum = items.some((item) =>
          songOf(
            item,
          )?.navigationEndpoint?.watchEndpoint?.playlistId?.startsWith(
            'OLAK5uy_',
          ),
        );
        if (!isAlbum) return;
        for (let index = items.length - 1; index > playing; index--) {
          const id = songOf(items[index])?.videoId ?? '';
          if (played.has(id) || played.has(originalOf(id) ?? '')) {
            store.dispatch({ type: 'REMOVE_ITEM', payload: index });
          }
        }
      };
      const restore = () => {
        if (!config) return;
        const { repeatMode, shuffleEnabled, items } = state();
        if (config.repeat && repeatMode !== config.repeatMode) {
          store.dispatch({ type: 'SET_REPEAT', payload: config.repeatMode });
        }
        if (
          config.shuffle &&
          config.shuffled &&
          !shuffleEnabled &&
          items.length > 1
        ) {
          document.querySelector<QueueElement>('#queue')?.queue.shuffle();
        }
      };
      // The site resets both modes in one go with clearing the queue, and again
      // with naming a new list. Any other change is the listener's.
      let changes: Partial<RememberModesConfig> = {};
      let bySite = false;
      let timer: number | undefined;
      const note = (change: Partial<RememberModesConfig>, site = false) => {
        Object.assign(changes, change);
        bySite ||= site;
        timer ??= window.setTimeout(() => {
          if (config && !bySite) {
            Object.assign(config, changes);
            setConfig(changes);
          }
          timer = undefined;
          changes = {};
          bySite = false;
        });
      };
      const removeHook = onStoreAction(({ type, payload }) => {
        if (type === 'CLEAR') {
          played.clear();
          note({}, true);
        } else if (type === 'SET_QUEUE_CONTEXT_PARAMS' && payload) {
          note({}, true);
          setTimeout(restore);
        } else if (type === 'SET_REPEAT') {
          note({ repeatMode: payload as RepeatMode });
        } else if (type === 'SET_SHUFFLE_ENABLED') {
          note({ shuffled: Boolean(payload) });
        } else if (type === 'RESET_SHUFFLE_ITEMS' || type === 'SHUFFLE') {
          setTimeout(() => {
            if (config?.unplayedOnly && state().shuffleEnabled) dropPlayed();
          });
        }
        return undefined;
      });
      removeListeners = () => {
        removeHook();
        video?.removeEventListener('timeupdate', onTime);
      };
      restore();
    },
    onConfigChange(newConfig) {
      config = newConfig;
    },
    stop() {
      run = undefined;
      // Steps still to come do nothing without it
      config = undefined;
      removeListeners?.();
    },
  },
});
