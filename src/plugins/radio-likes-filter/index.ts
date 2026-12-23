import { t } from '@/i18n';
import { appStore } from '@/providers/player-bar';
import { createPlugin } from '@/utils';

import { removable } from './removable';

export type RadioLikesFilterConfig = { enabled: boolean; minLikes: number };

const likesOf = (videoId: string) =>
  fetch(
    `https://return\u0079\u006f\u0075\u0074\u0075\u0062\u0065dislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`,
  )
    .then(async (response) =>
      response.ok
        ? ((await response.json()) as { likes?: number }).likes
        : undefined,
    )
    .catch(() => undefined);

export default createPlugin({
  name: () => t('plugins.radio-likes-filter.name'),
  description: () => t('plugins.radio-likes-filter.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, minLikes: 1000 } as RadioLikesFilterConfig,
  menu: async ({ getConfig, setConfig }) => {
    const { minLikes } = await getConfig();
    return [
      {
        label: t('plugins.radio-likes-filter.menu'),
        submenu: [100, 1000, 10_000, 100_000].map((likes) => ({
          label: likes.toLocaleString(),
          type: 'radio' as const,
          checked: minLikes === likes,
          click() {
            setConfig({ minLikes: likes });
          },
        })),
      },
    ];
  },
  renderer: {
    minLikes: 0,
    // Unknown counts are kept as undefined, and such songs stay
    likes: new Map<string, number | undefined>(),
    run: null as object | null,
    unsubscribe: undefined as (() => void) | undefined,
    async onPlayerApiReady(_, { getConfig }) {
      this.minLikes = (await getConfig()).minLikes;
      const run = {};
      this.run = run;
      let busy = false;
      const check = async () => {
        if (busy || this.run !== run) return;
        busy = true;
        try {
          for (;;) {
            const store = appStore();
            if (!store || this.run !== run) return;
            const found = removable(
              store.getState().queue,
              this.likes,
              this.minLikes,
            );
            if (!found) return;
            if (found.ask !== undefined) {
              this.likes.set(found.ask, await likesOf(found.ask));
              // The server is a volunteer's
              await new Promise((resolve) => setTimeout(resolve, 300));
            } else store.dispatch(found.remove);
          }
        } finally {
          busy = false;
        }
      };
      this.unsubscribe = appStore()?.subscribe(check);
      check();
    },
    onConfigChange({ minLikes }) {
      this.minLikes = minLikes;
    },
    stop() {
      this.run = null;
      this.unsubscribe?.();
    },
  },
});
