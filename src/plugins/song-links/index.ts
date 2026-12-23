import { clipboard } from 'electron';

import { t } from '@/i18n';
import { addMenuItem, showToast } from '@/plugins/utils/renderer';
import { isPlayerMenu } from '@/plugins/utils/renderer/check';
import { getSongInfo } from '@/providers/song-info-front';
import { createPlugin } from '@/utils';

import { findSong } from './find';
import { type Service, services } from './services';

import type { Song } from '@/utils/song-match';

export type SongLinksConfig = {
  enabled: boolean;
  services: Partial<Record<Service, boolean>>;
};

export default createPlugin({
  name: () => t('plugins.song-links.name'),
  description: () => t('plugins.song-links.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    services: {
      'spotify': true,
      'apple-music': true,
      'deezer': false,
      'tidal': false,
    },
  } as SongLinksConfig,
  menu: async ({ getConfig, setConfig }) => {
    const config = await getConfig();
    return services.map((service) => ({
      label: t(`plugins.song-links.services.${service}`),
      type: 'checkbox',
      checked: config.services[service],
      click({ checked }) {
        setConfig({ services: { [service]: checked } });
      },
    }));
  },
  backend: {
    start({ ipc }) {
      ipc.handle('song-links:copy', async (service: Service, song: Song) => {
        const { url, exact } = await findSong(service, song);
        await clipboard.writeText(url);
        return exact;
      });
    },
    stop({ ipc }) {
      ipc.removeHandler('song-links:copy');
    },
  },
  renderer: {
    config: null as SongLinksConfig | null,
    cleanup: [] as (() => void)[],
    async onPlayerApiReady(_, { getConfig, ipc }) {
      this.config = await getConfig();
      this.cleanup = [...services].reverse().map((service) =>
        addMenuItem(
          'M3.9 12A3.1 3.1 0 0 1 7 8.9h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12zM8 13h8v-2H8zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10z',
          (menu) =>
            isPlayerMenu(menu) && this.config?.services[service]
              ? t('plugins.song-links.menu', {
                  service: t(`plugins.song-links.services.${service}`),
                })
              : undefined,
          async () => {
            const { title, artist, album, songDuration } = getSongInfo();
            const names = {
              service: t(`plugins.song-links.services.${service}`),
            };
            const exact = (await ipc.invoke('song-links:copy', service, {
              title,
              artist,
              album,
              seconds: songDuration,
            } satisfies Song)) as boolean;
            showToast(
              exact
                ? t('plugins.song-links.toast.copied', names)
                : t('plugins.song-links.toast.search', names),
            );
          },
        ),
      );
    },
    onConfigChange(config) {
      this.config = config;
    },
    stop() {
      for (const clean of this.cleanup) clean();
      this.cleanup = [];
    },
  },
});
