import { dialog } from 'electron';
import { render } from 'solid-js/web';

import { t } from '@/i18n';
import { createPlugin } from '@/utils';

import { QualitySettingButton } from './templates/quality-setting-button';

import type { MusicPlayer } from '@/types/music-player';

export type QualityChangerConfig = {
  enabled: boolean;
  // The quality chosen last; empty for the site's own choice
  quality: string;
};

export default createPlugin({
  name: () => t('plugins.quality-changer.name'),
  description: () => t('plugins.quality-changer.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, quality: '' } as QualityChangerConfig,

  backend({ ipc, window }) {
    ipc.handle(
      'peard:quality-changer',
      async (qualityLabels: string[], currentIndex: number) =>
        await dialog.showMessageBox(window, {
          type: 'question',
          buttons: qualityLabels,
          defaultId: currentIndex,
          title: t(
            'plugins.quality-changer.backend.dialog.quality-changer.title',
          ),
          message: t(
            'plugins.quality-changer.backend.dialog.quality-changer.message',
          ),
          detail: t(
            'plugins.quality-changer.backend.dialog.quality-changer.detail',
            {
              quality: qualityLabels[currentIndex],
            },
          ),
          cancelId: -1,
        }),
    );
  },

  renderer: {
    qualitySettingsButtonContainer: document.createElement('div'),
    keepQuality: null as
      | ((event: CustomEvent<{ name: string }>) => void)
      | null,
    async onPlayerApiReady(api: MusicPlayer, context) {
      let { quality: kept } = await context.getConfig();
      const setQuality = (quality: string) => {
        api.setPlaybackQualityRange(quality);
        api.setPlaybackQuality(quality);
      };
      this.keepQuality = ({ detail }) => {
        if (!kept || detail.name !== 'dataloaded') return;
        const levels = api.getAvailableQualityLevels();
        // Best first: a video without the kept one gets the next one below
        const order = ['highres', 'hd2160', 'hd1440', 'hd1080', 'hd720'].concat(
          [...['large', 'medium', 'small', 'tiny']],
        );
        const best = order
          .slice(Math.max(order.indexOf(kept), 0))
          .find((level) => levels.includes(level));
        if (best) setQuality(best);
      };
      document.addEventListener('videodatachange', this.keepQuality);

      const chooseQuality = async (e: MouseEvent) => {
        e.stopPropagation();

        const qualityLevels = api.getAvailableQualityLevels();

        const currentIndex = qualityLevels.indexOf(api.getPlaybackQuality());

        const quality = (await context.ipc.invoke(
          'peard:quality-changer',
          // The levels end with the site's own choice, which has no label
          [
            ...api.getAvailableQualityLabels(),
            t('plugins.quality-changer.renderer.auto'),
          ],
          currentIndex,
        )) as {
          response: number;
        };

        if (quality.response === -1) {
          return;
        }

        const newQuality = qualityLevels[quality.response] ?? 'auto';
        setQuality(newQuality);
        kept = newQuality === 'auto' ? '' : newQuality;
        context.setConfig({ quality: kept });
      };

      render(
        () => (
          <QualitySettingButton
            label={t(
              'plugins.quality-changer.renderer.quality-settings-button.label',
            )}
            onClick={chooseQuality}
          />
        ),
        this.qualitySettingsButtonContainer,
      );

      const setup = () => {
        document
          .querySelector('.top-row-buttons.ytmusic-player')
          ?.prepend(this.qualitySettingsButtonContainer);
      };

      setup();
    },
    stop() {
      if (this.keepQuality) {
        document.removeEventListener('videodatachange', this.keepQuality);
      }
      document
        .querySelector('.top-row-buttons.ytmusic-player')
        ?.removeChild(this.qualitySettingsButtonContainer);
    },
  },
});
