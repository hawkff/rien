import prompt from 'custom-electron-prompt';

import { t } from '@/i18n';
import { albumColor } from '@/plugins/utils/renderer/album-color';
import { newerBar } from '@/providers/player-bar';
import promptOptions from '@/providers/prompt-options';
import { createPlugin } from '@/utils';
import { colorItem, sliderItem } from '@/utils/menu-view';

import {
  chooseLook,
  createLens,
  defaultGlass,
  type GlassLook,
  glassParts,
  glassStyles,
  glassVariables,
  hasLook,
  type LiquidGlassConfig,
  lookOf,
} from './look';
import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';

const lensId = 'rien-glass-lens';

let config: LiquidGlassConfig | undefined;
let api: MusicPlayer | undefined;
let sizes: ResizeObserver | undefined;
let lens: Element | undefined;
let album: string | undefined;

const setVariables = () => {
  if (!config) return;
  for (const [name, value] of Object.entries(glassVariables(config, album))) {
    document.body.style.setProperty(name, value);
  }
};

const readAlbum = async () => {
  if (config?.tint !== 'album' || !api) return;
  const color = await albumColor(api);
  if (!color) return;
  album = color;
  setVariables();
};

const applyLens = () => {
  sizes?.disconnect();
  sizes = undefined;
  const bar = document.querySelector(
    `ytmusic-app-layout > ytmusic-player-bar, ${newerBar}`,
  );
  if (!config?.bend || !config.parts.bar || !bar) {
    lens?.remove();
    lens = undefined;
    document.body.style.removeProperty('--rien-glass-lens');
    return;
  }
  // The lens has the bar's size, so it is made anew when that changes
  sizes = new ResizeObserver(([{ borderBoxSize }]) => {
    const { inlineSize, blockSize } = borderBoxSize[0];
    const [width, height] = [Math.round(inlineSize), Math.round(blockSize)];
    if (!width || !height || !config) return;
    lens?.remove();
    lens = createLens(lensId, width, height, config.radius, config.bend);
    document.body.append(lens);
    document.body.style.setProperty('--rien-glass-lens', `url(#${lensId})`);
  });
  sizes.observe(bar);
};

const apply = () => {
  if (!config) return;
  const { parts, progress, highlight } = config;
  document.body.setAttribute(
    'rien-glass',
    glassParts.filter((part) => parts[part]).join(' '),
  );
  document.body.setAttribute('rien-glass-progress', progress ? 'on' : 'off');
  document.body.setAttribute('rien-glass-highlight', highlight ? 'on' : 'off');
  setVariables();
  readAlbum();
  applyLens();
};

export default createPlugin({
  name: () => t('plugins.liquid-glass.name'),
  description: () => t('plugins.liquid-glass.description'),
  restartNeeded: false,
  config: defaultGlass,
  stylesheets: [style],
  menu: async ({ getConfig, setConfig, window, refresh }) => {
    const saved = await getConfig();
    const label = (key: string) => t(`plugins.liquid-glass.menu.${key}`);
    const ask = async (title: string, question: string, value = '') => {
      const text = await prompt(
        { title, label: question, type: 'input', value, ...promptOptions() },
        window,
      );
      return typeof text === 'string' ? text.trim() : undefined;
    };
    const own = Object.entries(saved.saved).filter(
      (entry): entry is [string, GlassLook] => entry[1] !== null,
    );
    const sameLook = (a: GlassLook, b: GlassLook) =>
      hasLook({ ...saved, ...a }, b);
    const choice = (name: string, look: Partial<GlassLook>) => ({
      label: name,
      type: 'radio' as const,
      checked: hasLook(saved, look),
      async click() {
        // Not `saved`: the menu bar's items can be older than the look
        await setConfig(chooseLook(await getConfig(), look));
        await refresh();
      },
    });
    const slider = (
      key:
        | 'opacity'
        | 'shine'
        | 'blur'
        | 'bend'
        | 'radius'
        | 'margin'
        | 'lift'
        | 'width',
      [min, max]: [number, number],
      unit: string,
      presets: number[],
    ) =>
      sliderItem(label(key), {
        value: saved[key],
        min,
        max,
        step: 1,
        unit,
        presets,
        set: (value) => setConfig({ [key]: value }),
      });
    const toggle = (key: 'progress' | 'highlight') => ({
      label: label(key),
      type: 'checkbox' as const,
      checked: saved[key],
      click({ checked }: { checked: boolean }) {
        setConfig({ [key]: checked });
      },
    });
    return [
      {
        label: label('style'),
        submenu: [
          ...Object.entries(glassStyles).map(([name, look]) =>
            choice(label(`styles.${name}`), look),
          ),
          ...own.map(([name, look]) => choice(name, look)),
          // The way back to a look that was made and not saved
          ...(saved.unsaved &&
          !hasLook(saved, saved.unsaved) &&
          !own.some(([, look]) => sameLook(look, saved.unsaved!))
            ? [choice(label('unsaved'), saved.unsaved)]
            : []),
        ],
      },
      {
        label: label('save'),
        async click() {
          const name = await ask(label('save'), label('save-prompt'));
          if (!name) return;
          await setConfig({ saved: { [name]: lookOf(await getConfig()) } });
          await refresh();
        },
      },
      ...own
        .filter(([, look]) => hasLook(saved, look))
        .map(([name]) => ({
          label: t('plugins.liquid-glass.menu.delete', { name }),
          async click() {
            await setConfig({ saved: { [name]: null } });
            await refresh();
          },
        })),
      {
        label: label('tint'),
        submenu: (['dark', 'light', 'album', 'color'] as const).map((tint) => ({
          label: label(`tints.${tint}`),
          type: 'radio',
          checked: saved.tint === tint,
          click() {
            setConfig({ tint });
          },
        })),
      },
      colorItem(
        label('color'),
        {
          value: saved.color,
          set: (color) => setConfig({ color, tint: 'color' }),
        },
        async () => {
          const text = await ask(
            label('color'),
            label('color-prompt'),
            saved.color,
          );
          if (text && /^#[\da-f]{6}$/i.test(text)) {
            setConfig({ color: text, tint: 'color' });
          }
        },
      ),
      { type: 'separator' },
      slider('opacity', [0, 100], '%', [14, 28, 42, 60, 80]),
      slider('blur', [0, 60], ' px', [0, 2, 8, 14, 30]),
      slider('bend', [0, 140], '', [0, 20, 60, 100]),
      slider('shine', [0, 100], '%', [0, 20, 38, 60]),
      { type: 'separator' },
      slider('radius', [0, 36], ' px', [0, 12, 24, 36]),
      slider('width', [40, 100], '%', [60, 72, 85, 100]),
      slider('margin', [0, 60], ' px', [0, 8, 16, 32]),
      slider('lift', [0, 40], ' px', [0, 10, 20]),
      toggle('progress'),
      toggle('highlight'),
      { type: 'separator' },
      {
        label: label('parts.label'),
        submenu: glassParts.map((part) => ({
          label: label(`parts.${part}`),
          type: 'checkbox',
          checked: saved.parts[part],
          click({ checked }) {
            setConfig({ parts: { [part]: checked } as typeof saved.parts });
          },
        })),
      },
    ];
  },
  renderer: {
    async onPlayerApiReady(player: MusicPlayer, { getConfig }) {
      api = player;
      config = await getConfig();
      document.addEventListener('videodatachange', readAlbum);
      apply();
    },
    onConfigChange(newConfig) {
      config = newConfig;
      apply();
    },
    stop() {
      config = undefined;
      document.removeEventListener('videodatachange', readAlbum);
      for (const name of ['', '-progress', '-highlight']) {
        document.body.removeAttribute(`rien-glass${name}`);
      }
      applyLens();
    },
  },
});
