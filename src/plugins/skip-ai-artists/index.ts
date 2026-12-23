import prompt from 'custom-electron-prompt';

import { t } from '@/i18n';
import { showToast } from '@/plugins/utils/renderer';
import { skip } from '@/providers/player-bar';
import promptOptions from '@/providers/prompt-options';
import { registerCallback, SongInfoEvent } from '@/providers/song-info';
import { createPlugin } from '@/utils';

import { knownVotes, load } from './list';
import { aiShare, type AiLimits } from './votes';

import type { MusicPlayer } from '@/types/music-player';

export type SkipAiArtistsConfig = AiLimits & { enabled: boolean };

export default createPlugin({
  name: () => t('plugins.skip-ai-artists.name'),
  description: () => t('plugins.skip-ai-artists.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    minVotes: 5,
    minShare: 70,
    never: [],
  } as SkipAiArtistsConfig,
  menu: async ({ getConfig, setConfig, window }) => {
    const config = await getConfig();
    const choices = (
      key: 'minVotes' | 'minShare',
      values: number[],
    ): Electron.MenuItemConstructorOptions => ({
      label: t(`plugins.skip-ai-artists.menu.${key}`),
      submenu: values.map((value) => ({
        label: key === 'minShare' ? `${value}%` : String(value),
        type: 'radio',
        checked: config[key] === value,
        click() {
          setConfig({ [key]: value });
        },
      })),
    });
    return [
      choices('minShare', [60, 70, 80, 90]),
      choices('minVotes', [3, 5, 10, 25]),
      {
        label: t('plugins.skip-ai-artists.menu.never'),
        async click() {
          const names = await prompt(
            {
              title: t('plugins.skip-ai-artists.menu.never'),
              label: t('plugins.skip-ai-artists.prompt'),
              type: 'input',
              value: (await getConfig()).never.join(', '),
              width: 500,
              ...promptOptions(),
            },
            window,
          );
          if (typeof names !== 'string') return;
          setConfig({
            never: names
              .split(',')
              .map((name) => name.trim())
              .filter(Boolean),
          });
        },
      },
    ];
  },
  backend: {
    config: null as SkipAiArtistsConfig | null,
    timer: undefined as NodeJS.Timeout | undefined,
    registered: false,
    async start({ getConfig, ipc }) {
      this.config = await getConfig();
      load();
      this.timer = setInterval(load, 60 * 60 * 1000);
      if (this.registered) return;
      this.registered = true;
      registerCallback(({ artist, videoId }, event) => {
        if (event !== SongInfoEvent.VideoSrcChanged || !this.config) return;
        const share = aiShare(knownVotes(), artist, this.config);
        if (share) ipc.send('skip-ai-artists:skip', { artist, share, videoId });
      });
    },
    onConfigChange(config) {
      this.config = config;
    },
    stop() {
      this.config = null;
      clearInterval(this.timer);
    },
  },
  renderer: {
    api: null as MusicPlayer | null,
    // Going back to a skipped song plays it
    skipped: new Set<string>(),
    start({ ipc }) {
      ipc.on(
        'skip-ai-artists:skip',
        (song: { artist: string; share: number; videoId: string }) => {
          const { api } = this;
          if (!api || this.skipped.has(song.videoId)) return;
          if (api.getVideoData()?.video_id !== song.videoId) return;
          this.skipped.add(song.videoId);
          skip('next', api);
          showToast(t('plugins.skip-ai-artists.toast', song));
        },
      );
    },
    onPlayerApiReady(api: MusicPlayer) {
      this.api = api;
    },
    stop({ ipc }) {
      this.api = null;
      ipc.removeAllListeners('skip-ai-artists:skip');
    },
  },
});
