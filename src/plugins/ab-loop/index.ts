import { t } from '@/i18n';
import { commandFor } from '@/plugins/mpv-keys/keys';
import { addMenuItem, clock, showToast } from '@/plugins/utils/renderer';
import { isPlayerMenu } from '@/plugins/utils/renderer/check';
import { createPlugin } from '@/utils';

import { type Loop, nextLoop } from './loop';

import type { MusicPlayer } from '@/types/music-player';

// mpv's key for it
const keys = new Map([['l', true]]);

export default createPlugin<
  unknown,
  unknown,
  {
    cleanup: (() => void)[];
    onPlayerApiReady(api: MusicPlayer): void;
    stop(): void;
  }
>({
  name: () => t('plugins.ab-loop.name'),
  description: () => t('plugins.ab-loop.description'),
  restartNeeded: false,
  config: { enabled: false },
  renderer: {
    cleanup: [],
    onPlayerApiReady(api: MusicPlayer) {
      const video = document.querySelector('video');
      if (!video) return;
      let loop: Loop = {};
      let song: string | undefined;
      const current = () => {
        const id = api.getVideoData()?.video_id;
        if (id !== song) {
          song = id;
          loop = {};
        }
        return loop;
      };
      const press = () => {
        loop = nextLoop(current(), video.currentTime);
        const { start, end } = loop;
        if (start === undefined) {
          showToast(t('plugins.ab-loop.toast.off'));
        } else if (end === undefined) {
          showToast(t('plugins.ab-loop.toast.start', { time: clock(start) }));
        } else {
          showToast(
            t('plugins.ab-loop.toast.on', {
              start: clock(start),
              end: clock(end),
            }),
          );
          video.currentTime = start;
        }
      };
      const repeat = () => {
        const { start, end } = current();
        if (
          start !== undefined &&
          end !== undefined &&
          video.currentTime >= end
        )
          video.currentTime = start;
      };
      const onKey = (event: KeyboardEvent) => {
        if (!commandFor(event, keys)) return;
        // The site seeks with this key
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) press();
      };
      video.addEventListener('timeupdate', repeat);
      window.addEventListener('keydown', onKey, true);
      this.cleanup = [
        () => video.removeEventListener('timeupdate', repeat),
        () => window.removeEventListener('keydown', onKey, true),
        addMenuItem(
          'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
          (menu) => {
            if (!isPlayerMenu(menu)) return undefined;
            const { start, end } = current();
            if (end !== undefined) return t('plugins.ab-loop.menu.off');
            return t(
              start === undefined
                ? 'plugins.ab-loop.menu.start'
                : 'plugins.ab-loop.menu.end',
            );
          },
          press,
        ),
      ];
    },
    stop() {
      for (const clean of this.cleanup) clean();
      this.cleanup = [];
    },
  },
});
