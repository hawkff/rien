import { t } from '@/i18n';
import { createPlugin } from '@/utils';
import { sliderItem } from '@/utils/menu-view';

import style from './style.css?inline';

const switches = ['bar', 'page', 'spin', 'grooves'] as const;

export type SpinningVinylConfig = {
  enabled: boolean;
  // Seconds for a turn. A real record takes 1.8.
  turn: number;
} & Record<(typeof switches)[number], boolean>;

const events = ['play', 'playing', 'pause', 'ended'];
const onPlaying = () => {
  const video = document.querySelector('video');
  document.body.toggleAttribute(
    'rien-playing',
    !!video && !video.paused && !document.hidden,
  );
};

const apply = (config?: SpinningVinylConfig) => {
  if (!config) {
    document.body.removeAttribute('rien-vinyl');
    return;
  }
  document.body.setAttribute(
    'rien-vinyl',
    switches.filter((key) => config[key]).join(' '),
  );
  document.body.style.setProperty('--rien-vinyl-turn', `${config.turn}s`);
};

export default createPlugin({
  name: () => t('plugins.spinning-vinyl.name'),
  description: () => t('plugins.spinning-vinyl.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    bar: true,
    page: false,
    spin: true,
    grooves: true,
    turn: 12,
  } as SpinningVinylConfig,
  stylesheets: [style],
  menu: async ({ getConfig, setConfig }) => {
    const saved = await getConfig();
    return [
      ...switches.map((key) => ({
        label: t(`plugins.spinning-vinyl.menu.${key}`),
        type: 'checkbox' as const,
        checked: saved[key],
        click({ checked }: { checked: boolean }) {
          setConfig({ [key]: checked });
        },
      })),
      sliderItem(t('plugins.spinning-vinyl.menu.turn'), {
        value: saved.turn,
        min: 2,
        max: 30,
        step: 1,
        unit: ' s',
        presets: [2, 6, 12, 20],
        set: (turn) => setConfig({ turn }),
      }),
    ];
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig }) {
      apply(await getConfig());
      const video = document.querySelector('video');
      for (const event of events) video?.addEventListener(event, onPlaying);
      document.addEventListener('visibilitychange', onPlaying);
      onPlaying();
    },
    onConfigChange(config) {
      apply(config);
    },
    stop() {
      const video = document.querySelector('video');
      for (const event of events) video?.removeEventListener(event, onPlaying);
      document.removeEventListener('visibilitychange', onPlaying);
      document.body.removeAttribute('rien-playing');
      apply();
    },
  },
});
