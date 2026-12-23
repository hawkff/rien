import { t } from '@/i18n';
import { addAudioEffect, getAudioContext } from '@/providers/audio-output';
import { createPlugin } from '@/utils';

import { loudnessGain, type LoudnessMode } from './gain';

import type { MusicPlayer } from '@/types/music-player';

export type LoudnessConfig = { enabled: boolean; mode: LoudnessMode };

let mode: LoudnessMode = 'original';
let api: MusicPlayer | undefined;
let gain: GainNode | undefined;
let remove: (() => void) | undefined;

const apply = (): void => {
  if (!gain) return;
  const { loudnessDb } =
    api?.getPlayerResponse()?.playerConfig?.audioConfig ?? {};
  gain.gain.setTargetAtTime(
    loudnessGain(mode, loudnessDb),
    gain.context.currentTime,
    0.05,
  );
};

export default createPlugin({
  name: () => t('plugins.loudness.name'),
  description: () => t('plugins.loudness.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, mode: 'original' } as LoudnessConfig,
  menu: async ({ getConfig, setConfig }) => {
    const config = await getConfig();
    return (['original', 'even'] as const).map((choice) => ({
      label: t(`plugins.loudness.menu.${choice}`),
      type: 'radio',
      checked: config.mode === choice,
      click() {
        setConfig({ mode: choice });
      },
    }));
  },
  renderer: {
    async onPlayerApiReady(player: MusicPlayer, { getConfig }) {
      const context = getAudioContext();
      if (!context) return;
      api = player;
      mode = (await getConfig()).mode;
      gain = context.createGain();
      // Keeps a raised song's peaks from clipping
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.1;
      remove = addAudioEffect([gain, limiter]);
      document.addEventListener('videodatachange', apply);
      apply();
    },
    onConfigChange(config) {
      mode = config.mode;
      apply();
    },
    stop() {
      document.removeEventListener('videodatachange', apply);
      remove?.();
      remove = undefined;
      gain = undefined;
    },
  },
});
