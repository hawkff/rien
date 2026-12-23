import { t } from '@/i18n';
import { newerBar, playerBar } from '@/providers/player-bar';
import { createPlugin } from '@/utils';
import { waitForElement } from '@/utils/wait-for-element';

import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';

let label: HTMLElement | undefined;
let observer: MutationObserver | undefined;
let place: (() => void) | undefined;

export default createPlugin({
  name: () => t('plugins.view-count.name'),
  description: () => t('plugins.view-count.description'),
  restartNeeded: false,
  config: { enabled: false },
  stylesheets: [style],
  renderer: {
    onPlayerApiReady(api: MusicPlayer) {
      const own = Object.assign(document.createElement('span'), {
        className: 'rien-views',
      });
      label = own;
      const format = new Intl.NumberFormat(
        document.documentElement.lang || undefined,
        { notation: 'compact' },
      );
      place = () => {
        const views = Number(api.getPlayerResponse()?.videoDetails?.viewCount);
        const text = views
          ? t('plugins.view-count.views', { views: format.format(views) })
          : '';
        if (own.textContent !== text) own.textContent = text;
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
      label?.remove();
    },
  },
});
