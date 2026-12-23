import { t } from '@/i18n';
import { addAudioEffect, getAudioContext } from '@/providers/audio-output';
import { createPlugin } from '@/utils';

import {
  defaultPresets,
  presetConfigs,
  type Preset,
  type FilterConfig,
} from './presets';

import type { MenuTemplate } from '@/menu';
import type { MenuContext } from '@/types/contexts';

export type EqualizerPluginConfig = {
  enabled: boolean;
  filters: FilterConfig[];
  presets: { [preset in Preset]: boolean };
};

const createFilters = (
  context: AudioContext,
  { filters, presets }: EqualizerPluginConfig,
) =>
  [
    ...filters,
    ...defaultPresets
      .filter((preset) => presets[preset])
      .map((preset) => presetConfigs[preset]),
  ].map(({ type, frequency, Q, gain }) => {
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency; // in Hz
    filter.Q.value = Q;
    filter.gain.value = gain; // in dB
    return filter;
  });

let current: EqualizerPluginConfig | undefined;
let remove: (() => void) | undefined;

const apply = () => {
  remove?.();
  const context = getAudioContext();
  remove =
    context && current
      ? addAudioEffect(createFilters(context, current))
      : undefined;
};

export default createPlugin({
  name: () => t('plugins.equalizer.name'),
  description: () => t('plugins.equalizer.description'),
  restartNeeded: false,
  addedVersion: '3.7.X',
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    filters: [],
    presets: { 'bass-booster': false },
  } as EqualizerPluginConfig,
  menu: async ({
    getConfig,
    setConfig,
  }: MenuContext<EqualizerPluginConfig>): Promise<MenuTemplate> => {
    const config = await getConfig();

    return [
      {
        label: t('plugins.equalizer.menu.presets.label'),
        type: 'submenu',
        submenu: defaultPresets.map((preset) => ({
          label: t(`plugins.equalizer.menu.presets.list.${preset}`),
          type: 'radio',
          checked: config.presets[preset],
          click() {
            setConfig({
              presets: { ...config.presets, [preset]: !config.presets[preset] },
            });
          },
        })),
      },
    ];
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig }) {
      current = await getConfig();
      apply();
    },
    onConfigChange(config) {
      current = config;
      apply();
    },
    stop() {
      current = undefined;
      apply();
    },
  },
});
