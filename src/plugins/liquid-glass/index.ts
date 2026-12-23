import { t } from '@/i18n';
import { albumColor } from '@/plugins/utils/renderer/album-color';
import { newerBar } from '@/providers/player-bar';
import { createPlugin } from '@/utils';

import { displacement } from './refraction';
import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';

export type LiquidGlassConfig = {
  enabled: boolean;
  tint: 'dark' | 'light' | 'album';
  blur: number;
  refraction: boolean;
};

const lensId = 'rien-glass-lens';
const tints = { dark: '24, 24, 28', light: '255, 255, 255' };

let config: LiquidGlassConfig | undefined;
let api: MusicPlayer | undefined;
let sizes: ResizeObserver | undefined;
let lens: SVGSVGElement | undefined;

const setVariable = (name: string, value: string) =>
  document.body.style.setProperty(`--rien-glass-${name}`, value);

const applyTint = async () => {
  const tint = config?.tint;
  if (!tint) return;
  const color = tint === 'album' ? api && (await albumColor(api)) : tints[tint];
  // Changed, or turned off, while the cover loaded
  if (config?.tint !== tint) return;
  if (color) setVariable('tint', color);
  setVariable('fill', tint === 'light' ? '0.16' : '0.42');
};

// The lens has the bar's size, so it is made anew when that changes
const makeLens = (width: number, height: number) => {
  if (!width || !height) return;
  const canvas = Object.assign(document.createElement('canvas'), {
    width,
    height,
  });
  canvas
    .getContext('2d')!
    .putImageData(
      new ImageData(displacement(width, height, 24, 18), width, height),
      0,
      0,
    );
  const ns = 'http://www.w3.org/2000/svg';
  const create = (tag: string, attributes: Record<string, string | number>) => {
    const element = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) {
      element.setAttribute(name, String(value));
    }
    return element;
  };
  const svg = create('svg', { width: 0, height: 0, 'aria-hidden': 'true' });
  const filter = create('filter', {
    'id': lensId,
    'x': 0,
    'y': 0,
    width,
    height,
    'filterUnits': 'userSpaceOnUse',
    'primitiveUnits': 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  });
  filter.append(
    create('feImage', {
      x: 0,
      y: 0,
      width,
      height,
      href: canvas.toDataURL(),
      result: 'map',
    }),
    create('feDisplacementMap', {
      in: 'SourceGraphic',
      in2: 'map',
      scale: 60,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
    }),
  );
  svg.append(filter);
  lens?.remove();
  lens = svg as SVGSVGElement;
  document.body.append(svg);
  setVariable('lens', `url(#${lensId})`);
};

const applyRefraction = () => {
  sizes?.disconnect();
  sizes = undefined;
  const bar = document.querySelector(
    `ytmusic-app-layout > ytmusic-player-bar, ${newerBar}`,
  );
  if (!config?.refraction || !bar) {
    lens?.remove();
    lens = undefined;
    document.body.style.removeProperty('--rien-glass-lens');
    return;
  }
  sizes = new ResizeObserver(([{ borderBoxSize }]) => {
    const { inlineSize, blockSize } = borderBoxSize[0];
    makeLens(Math.round(inlineSize), Math.round(blockSize));
  });
  sizes.observe(bar);
};

const apply = () => {
  if (!config) return;
  setVariable('radius', `${config.blur}px`);
  applyTint();
  applyRefraction();
};

export default createPlugin({
  name: () => t('plugins.liquid-glass.name'),
  description: () => t('plugins.liquid-glass.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    tint: 'dark',
    blur: 8,
    refraction: true,
  } as LiquidGlassConfig,
  stylesheets: [style],
  menu: async ({ getConfig, setConfig }) => {
    const saved = await getConfig();
    return [
      ...(['dark', 'light', 'album'] as const).map((tint) => ({
        label: t(`plugins.liquid-glass.menu.${tint}`),
        type: 'radio' as const,
        checked: saved.tint === tint,
        click() {
          setConfig({ tint });
        },
      })),
      { type: 'separator' },
      {
        label: t('plugins.liquid-glass.menu.blur'),
        submenu: [2, 5, 8, 14, 24, 40].map((blur) => ({
          label: `${blur} px`,
          type: 'radio' as const,
          checked: saved.blur === blur,
          click() {
            setConfig({ blur });
          },
        })),
      },
      {
        label: t('plugins.liquid-glass.menu.refraction'),
        type: 'checkbox',
        checked: saved.refraction,
        click({ checked }) {
          setConfig({ refraction: checked });
        },
      },
    ];
  },
  renderer: {
    async onPlayerApiReady(player: MusicPlayer, { getConfig }) {
      api = player;
      config = await getConfig();
      document.body.setAttribute('rien-glass', '');
      document.addEventListener('videodatachange', applyTint);
      apply();
    },
    onConfigChange(newConfig) {
      config = newConfig;
      apply();
    },
    stop() {
      config = undefined;
      document.removeEventListener('videodatachange', applyTint);
      document.body.removeAttribute('rien-glass');
      applyRefraction();
    },
  },
});
