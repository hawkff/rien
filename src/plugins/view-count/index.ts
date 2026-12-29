import { t } from '@/i18n';
import { newerBar, playerBar } from '@/providers/player-bar';
import { createPlugin } from '@/utils';
import { waitForElement } from '@/utils/wait-for-element';

import { uploadDate } from './date';
import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';

type Config = { enabled: boolean; date: 'off' | 'relative' | 'exact' };

let mode: Config['date'] = 'off';

let label: HTMLElement | undefined;
let observer: MutationObserver | undefined;
let place: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.view-count.name'),
  description: () => t('plugins.view-count.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, date: 'off' } as Config,
  menu: async ({ getConfig, setConfig }) => {
    const saved = await getConfig();
    return [
      {
        label: t('plugins.view-count.date'),
        submenu: (['off', 'relative', 'exact'] as const).map((date) => ({
          label: t(`plugins.view-count.${date}`),
          type: 'radio' as const,
          checked: saved.date === date,
          click: () => setConfig({ date }),
        })),
      },
    ];
  },
  stylesheets: [style],
  renderer: {
    onConfigChange(config) {
      mode = config.date;
      place?.();
    },
    async onPlayerApiReady(api: MusicPlayer, { getConfig }) {
      const own = Object.assign(document.createElement('span'), {
        className: 'rien-views',
      });
      label = own;
      const saved = await getConfig();
      if (label !== own) return;
      mode = saved.date;
      const locale = document.documentElement.lang || undefined;
      const format = new Intl.NumberFormat(locale, { notation: 'compact' });
      const formatDate = uploadDate(locale);
      place = () => {
        const response = api.getPlayerResponse();
        const views = Number(response?.videoDetails?.viewCount);
        const date = response?.microformat?.microformatDataRenderer?.uploadDate;
        const text = [
          views
            ? t('plugins.view-count.views', { views: format.format(views) })
            : '',
          mode !== 'off' && date && formatDate(date, mode),
        ]
          .filter(Boolean)
          .join(' · ');
        if (own.textContent !== text) {
          own.textContent = text;
          own.title = text;
        }
        // The newer bar's menu button, where it shows no like buttons
        const buttons =
          document.querySelector('ytmusic-player-bar #like-button-renderer') ??
          document
            .querySelector(playerBar.like)
            ?.closest(
              'segmented-like-dislike-button-view-model, like-button-view-model',
            ) ??
          document.querySelector(`${newerBar} [client-ve-type="7591"]`);
        if (buttons && buttons.previousElementSibling !== own) {
          buttons.before(own);
        }
      };
      // The newer bar renders its buttons anew for each song
      const watcher = new MutationObserver(place);
      observer = watcher;
      // The bar can come later than the player
      waitForElement(`ytmusic-player-bar, ${newerBar}`).then((bar) => {
        if (observer !== watcher) return;
        watcher.observe(bar, { childList: true, subtree: true });
        place?.();
      });
      document.addEventListener('videodatachange', place);
      place();
    },
    stop() {
      observer?.disconnect();
      observer = undefined;
      if (place) document.removeEventListener('videodatachange', place);
      place = undefined;
      label?.remove();
      label = undefined;
    },
  },
});
