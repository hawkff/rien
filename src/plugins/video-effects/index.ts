import { t } from '@/i18n';
import { createPlugin } from '@/utils';

const effects = {
  'black-and-white': 'grayscale(1)',
  'sepia': 'sepia(0.9)',
  'vivid': 'saturate(1.7) contrast(1.08)',
  'warm': 'sepia(0.35) saturate(1.4)',
  'cool': 'hue-rotate(-14deg) saturate(1.1) brightness(1.03)',
  'faded': 'contrast(0.82) brightness(1.1) saturate(0.75)',
  'high-contrast': 'contrast(1.4)',
  'inverted': 'invert(1) hue-rotate(180deg)',
  'dimmed': 'brightness(0.6)',
  'blurred': 'blur(14px)',
} as const;
type Effect = keyof typeof effects;

export type VideoEffectsConfig = { enabled: boolean; effect: Effect };

const names = Object.keys(effects) as Effect[];
const show = (effect?: Effect) => {
  const video = document.querySelector<HTMLElement>(
    '#movie_player .html5-video-container video',
  );
  if (video) video.style.filter = effect ? effects[effect] : '';
};

export default createPlugin({
  name: () => t('plugins.video-effects.name'),
  description: () => t('plugins.video-effects.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, effect: 'black-and-white' } as VideoEffectsConfig,
  menu: async ({ getConfig, setConfig }) => {
    const saved = await getConfig();
    return names.map((effect) => ({
      label: t(`plugins.video-effects.menu.${effect}`),
      type: 'radio',
      checked: saved.effect === effect,
      click() {
        setConfig({ effect });
      },
    }));
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig }) {
      show((await getConfig()).effect);
    },
    onConfigChange({ effect }) {
      show(effect);
    },
    stop() {
      show();
    },
  },
});
