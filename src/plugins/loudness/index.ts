import { t } from '@/i18n';
import { addAudioEffect, getAudioContext } from '@/providers/audio-output';
import { createPlugin } from '@/utils';
import { sliderItem } from '@/utils/menu-view';

import { loudnessGain, type LoudnessMode, siteTarget } from './gain';

import type { MusicPlayer } from '@/types/music-player';

export type LoudnessConfig = {
  enabled: boolean;
  mode: LoudnessMode;
  // In LUFS and dB, for `even`
  target: number;
  mostBoost: number;
  // Not the site's compressed copy of the sound, which it calls stable volume
  noDrc: boolean;
};

let config: LoudnessConfig | undefined;
let api: MusicPlayer | undefined;
let gain: GainNode | undefined;
let remove: (() => void) | undefined;

const apply = (): void => {
  if (!gain || !config) return;
  const { loudnessDb } =
    api?.getPlayerResponse()?.playerConfig?.audioConfig ?? {};
  gain.gain.setTargetAtTime(
    loudnessGain(config.mode, loudnessDb, config.target, config.mostBoost),
    gain.context.currentTime,
    0.05,
  );
};

// The player's own setting, in the form it saves it. It reads it for each song.
const drcSetting = '\u0079\u0074-player-drc-pref';
// What the listener had chosen before
const drcBefore = 'rien-drc-before';
const applyDrc = (off: boolean) => {
  const before = localStorage.getItem(drcBefore);
  if (!off) {
    if (before) localStorage.setItem(drcSetting, before);
    else localStorage.removeItem(drcSetting);
    localStorage.removeItem(drcBefore);
    return;
  }
  if (before === null) {
    localStorage.setItem(drcBefore, localStorage.getItem(drcSetting) ?? '');
  }
  const creation = Date.now();
  localStorage.setItem(
    drcSetting,
    JSON.stringify({
      data: '0',
      expiration: creation + 365 * 24 * 60 * 60 * 1000,
      creation,
    }),
  );
};

export default createPlugin({
  name: () => t('plugins.loudness.name'),
  description: () => t('plugins.loudness.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    mode: 'original',
    target: siteTarget,
    mostBoost: 12,
    noDrc: false,
  } as LoudnessConfig,
  menu: async ({ getConfig, setConfig }) => {
    const saved = await getConfig();
    const slider = (
      key: 'target' | 'mostBoost',
      [min, max]: [number, number],
      unit: string,
      presets: number[],
    ) =>
      sliderItem(t(`plugins.loudness.menu.${key}`), {
        value: saved[key],
        min,
        max,
        step: 1,
        unit,
        presets,
        set: (value) => setConfig({ [key]: value }),
      });
    return [
      ...(['original', 'even'] as const).map((choice) => ({
        label: t(`plugins.loudness.menu.${choice}`),
        type: 'radio' as const,
        checked: saved.mode === choice,
        click() {
          setConfig({ mode: choice });
        },
      })),
      { type: 'separator' },
      slider('target', [-24, siteTarget], ' LUFS', [
        ...[-18, -14, -11, -9, siteTarget],
      ]),
      slider('mostBoost', [0, 15], ' dB', [3, 6, 9, 12]),
      {
        label: t('plugins.loudness.menu.noDrc'),
        type: 'checkbox',
        checked: saved.noDrc,
        click({ checked }) {
          setConfig({ noDrc: checked });
        },
      },
    ];
  },
  renderer: {
    async onPlayerApiReady(player: MusicPlayer, { getConfig }) {
      const context = getAudioContext();
      if (!context) return;
      api = player;
      config = await getConfig();
      if (config.noDrc) applyDrc(true);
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
    onConfigChange(newConfig) {
      if (config && config.noDrc !== newConfig.noDrc) {
        applyDrc(newConfig.noDrc);
      }
      config = newConfig;
      apply();
    },
    stop() {
      if (config?.noDrc) applyDrc(false);
      document.removeEventListener('videodatachange', apply);
      remove?.();
      remove = undefined;
      gain = undefined;
    },
  },
});
