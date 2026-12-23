import prompt from 'custom-electron-prompt';

import { t } from '@/i18n';
import { addMenuItem, menuTarget, showToast } from '@/plugins/utils/renderer';
import promptOptions from '@/providers/prompt-options';
import { swapSongs } from '@/providers/queue';
import { createPlugin } from '@/utils';

import { videoIdIn } from './link';

export type SongReplacementsConfig = {
  enabled: boolean;
  // Video IDs by the video ID they replace; null where one was removed
  songs: Record<string, string | null>;
};

let songs: SongReplacementsConfig['songs'] = {};
let cleanup: (() => void)[] = [];
// This start's own: a stop while it waits for the settings ends it
let run: object | undefined;

export default createPlugin({
  name: () => t('plugins.song-replacements.name'),
  description: () => t('plugins.song-replacements.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, songs: {} } as SongReplacementsConfig,
  backend: {
    start({ ipc, window }) {
      ipc.handle('song-replacements:ask', () =>
        prompt(
          {
            title: t('plugins.song-replacements.name'),
            label: t('plugins.song-replacements.prompt'),
            type: 'input',
            width: 500,
            ...promptOptions(),
          },
          window,
        ),
      );
    },
    stop({ ipc }) {
      ipc.removeHandler('song-replacements:ask');
    },
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig, setConfig, ipc }) {
      const own = {};
      run = own;
      ({ songs } = await getConfig());
      if (run !== own) return;
      const swap = swapSongs(({ videoId }) =>
        Promise.resolve(songs[videoId] ?? undefined),
      );
      // The song a menu stands for: its own, or the one that it replaced
      const replaced = (id: string) =>
        songs[id] ? id : Object.keys(songs).find((from) => songs[from] === id);
      cleanup = [
        swap.stop,
        addMenuItem(
          'M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z',
          (menu) => {
            const { videoId } = menuTarget(menu);
            if (!videoId) return undefined;
            return replaced(videoId)
              ? t('plugins.song-replacements.menu.remove')
              : t('plugins.song-replacements.menu.replace');
          },
          async (menu) => {
            const { videoId } = menuTarget(menu);
            if (!videoId) return;
            const from = replaced(videoId);
            if (from) {
              const to = songs[from];
              songs = { ...songs, [from]: null };
              setConfig({ songs });
              if (to) await swap.undo(to, from);
              showToast(t('plugins.song-replacements.toast.removed'));
              return;
            }
            const text = (await ipc.invoke('song-replacements:ask')) as
              | string
              | null;
            if (!text) return;
            const to = videoIdIn(text);
            if (!to || to === videoId) {
              showToast(t('plugins.song-replacements.toast.no-song'));
              return;
            }
            songs = { ...songs, [videoId]: to };
            setConfig({ songs });
            swap.again();
            showToast(t('plugins.song-replacements.toast.replaced'));
          },
        ),
      ];
    },
    stop() {
      run = undefined;
      for (const clean of cleanup) clean();
      cleanup = [];
    },
  },
});
