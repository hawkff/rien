import { t } from '@/i18n';
import { albumColor, coverUrl } from '@/plugins/utils/renderer/album-color';
import { newerBar } from '@/providers/player-bar';
import { createPlugin } from '@/utils';

import { readForPage } from './files';
import { menu } from './menu';
import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';

export type CustomLookConfig = {
  enabled: boolean;
  // The name of an installed font, or a font file
  font: string;
  fontFile: string;
  logo: 'site' | 'none' | 'image';
  logoFile: string;
  bar: 'site' | 'album' | 'color';
  barColor: string;
  // `blended` melts the cover into the player page
  cover: 'site' | 'blended' | 'record';
  // The one in the player bar
  smallCover: 'site' | 'round' | 'record';
  // Colors, or empty for the site's
  background: string;
  accent: string;
};

let config: CustomLookConfig | undefined;
let api: MusicPlayer | undefined;
let read: ((file: string) => Promise<string | undefined>) | undefined;
let face: FontFace | undefined;

const mark = (name: string, value?: string) => {
  if (value === undefined) document.body.removeAttribute(`rien-${name}`);
  else document.body.setAttribute(`rien-${name}`, value);
};
const setVariable = (name: string, value: string) =>
  document.body.style.setProperty(`--rien-${name}`, value);

// What follows the song
const onSong = async () => {
  const now = config;
  if (!now || !api) return;
  if (now.cover === 'blended') {
    setVariable('cover', `url("${coverUrl(api) ?? ''}")`);
  }
  if (now.bar === 'album') {
    const color = await albumColor(api);
    if (config === now && color) setVariable('bar', color);
  }
};

// Records turn while the song plays and can be seen
const onPlaying = () => {
  const video = document.querySelector('video');
  document.body.toggleAttribute(
    'rien-playing',
    !!video && !video.paused && !document.hidden,
  );
};
// How far the newer bar's progress line is, for one in another color
const onProgress = () => {
  if (!config?.accent) return;
  const line = document.querySelector<HTMLInputElement>(
    `${newerBar} .ytMusicMiniPlayerProgressBar`,
  );
  if (!line) return;
  const share = Number(line.value) / (Number(line.max) || 1);
  line.style.setProperty('--rien-progress', `${(share * 100).toFixed(2)}%`);
};
const videoEvents = ['play', 'playing', 'pause', 'ended'];

const listen = (on: boolean) => {
  const video = document.querySelector('video');
  const change = on ? 'addEventListener' : 'removeEventListener';
  document[change]('videodatachange', onSong);
  document[change]('visibilitychange', onPlaying);
  for (const event of videoEvents) video?.[change](event, onPlaying);
  video?.[change]('timeupdate', onProgress);
  document[change]('input', onProgress);
  if (on) onPlaying();
};

const apply = async () => {
  const now = config;
  if (!now) return;
  mark('bar', now.bar === 'site' ? undefined : now.bar);
  if (now.bar === 'color') {
    const color = parseInt(now.barColor.slice(1), 16);
    setVariable('bar', [16, 8, 0].map((by) => (color >> by) & 255).join(', '));
  }
  mark('cover', now.cover);
  mark('small-cover', now.smallCover === 'site' ? undefined : now.smallCover);
  for (const name of ['background', 'accent'] as const) {
    if (now[name]) setVariable(name, now[name]);
    mark(name, now[name] ? '' : undefined);
  }
  onProgress();
  onSong();

  const logo = now.logo === 'image' ? await read?.(now.logoFile) : undefined;
  if (config !== now) return;
  if (logo) setVariable('logo', `url("${logo}")`);
  // A picture that is gone leaves the site's
  mark('logo', now.logo === 'image' && !logo ? undefined : now.logo);

  const file = now.fontFile && (await read?.(now.fontFile));
  if (config !== now) return;
  if (face) document.fonts.delete(face);
  face = undefined;
  if (file) {
    const loaded = await new FontFace('Rien Custom', `url("${file}")`)
      .load()
      .catch((): undefined => undefined);
    if (config !== now) return;
    if (loaded) document.fonts.add((face = loaded));
  }
  const font = face ? 'Rien Custom' : now.font;
  if (font) setVariable('font', JSON.stringify(font));
  mark('font', font ? '' : undefined);
};

export default createPlugin({
  name: () => t('plugins.custom-look.name'),
  description: () => t('plugins.custom-look.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    font: '',
    fontFile: '',
    logo: 'site',
    logoFile: '',
    bar: 'album',
    barColor: '#1a1a2e',
    cover: 'blended',
    smallCover: 'site',
    background: '',
    accent: '',
  } as CustomLookConfig,
  stylesheets: [style],
  menu,
  backend: {
    start({ ipc, getConfig }) {
      // Only the files that the listener chose
      ipc.handle('custom-look:file', async (file: string) => {
        const { fontFile, logoFile } = await getConfig();
        return [fontFile, logoFile].includes(file)
          ? readForPage(file)
          : undefined;
      });
    },
    stop({ ipc }) {
      ipc.removeHandler('custom-look:file');
    },
  },
  renderer: {
    async onPlayerApiReady(player: MusicPlayer, { getConfig, ipc }) {
      api = player;
      read = (file) =>
        ipc.invoke('custom-look:file', file) as Promise<string | undefined>;
      config = await getConfig();
      listen(true);
      apply();
    },
    onConfigChange(newConfig) {
      config = newConfig;
      apply();
    },
    stop() {
      config = undefined;
      listen(false);
      for (const name of [
        ...['font', 'logo', 'bar', 'cover', 'small-cover'],
        ...['background', 'accent', 'playing'],
      ]) {
        mark(name);
      }
      if (face) document.fonts.delete(face);
      face = undefined;
    },
  },
});
