import { getAudioContext } from '@/providers/audio-output';
import { getSongInfo } from '@/providers/song-info-front';
import { createRenderer } from '@/utils';
import { waitForElement } from '@/utils/wait-for-element';

import { watchOutput } from './output';
import { disposeReactiveRoot } from './reactive-root';
import {
  config,
  isVisible,
  outputKey,
  outputOffset,
  setConfig,
  setCurrentTime,
  setOutputKey,
  timing,
} from './signals';
import { fetchLyrics, lyricsStore } from './store';
import { setupTranslation } from './translation';
import { selectors, tabStates } from './utils';

import type { SyncedLyricsPluginConfig } from '../types';
import type { SongInfo } from '@/providers/song-info';
import type { RendererContext } from '@/types/contexts';
import type { MusicPlayer } from '@/types/music-player';

export let _ytAPI: MusicPlayer | null = null;
export let netFetch: (
  url: string,
  init?: RequestInit,
) => Promise<[number, string, Record<string, string>]>;
// These run in the main process: the first two in the native module.
export let detectLanguage: (text: string) => Promise<string | null>;
export let romanizeJapanese: (text: string) => Promise<string>;
export let romanizeInMain: (language: string, text: string) => Promise<string>;
export let translateInMain: (
  lines: string[],
  to: string,
) => Promise<string[] | null>;
export let askSong: (current: string) => Promise<string | null>;

const onSongInfo = (_event: unknown, info: SongInfo) => fetchLyrics(info);

export const renderer = createRenderer<
  {
    observerCallback: MutationCallback;
    observer?: MutationObserver;
    videoDataChange: () => Promise<void>;
    updateTimestampInterval?: NodeJS.Timeout | string | number;
    unwatchOutput?: () => void;
  },
  SyncedLyricsPluginConfig
>({
  onConfigChange(newConfig) {
    const addedProviders = newConfig.wordSync && !config()?.wordSync;
    setConfig(newConfig);
    // Adjusting timing must not retry failed searches.
    const info = getSongInfo();
    if (addedProviders && info.videoId) fetchLyrics(info);
  },

  observerCallback(mutations: MutationRecord[]) {
    for (const mutation of mutations) {
      const header = mutation.target as HTMLElement;

      switch (mutation.attributeName) {
        case 'disabled':
          header.removeAttribute('disabled');
          break;
        case 'aria-selected':
          tabStates[header.ariaSelected ?? 'false']();
          break;
      }
    }
  },

  async onPlayerApiReady(api: MusicPlayer) {
    _ytAPI = api;
    this.unwatchOutput?.();
    const context = getAudioContext();
    if (context) {
      this.unwatchOutput = watchOutput(
        context,
        navigator.mediaDevices,
        setOutputKey,
      );
    }

    api.addEventListener('videodatachange', this.videoDataChange);

    await this.videoDataChange();
  },
  async videoDataChange() {
    if (!this.updateTimestampInterval) {
      this.updateTimestampInterval = setInterval(() => {
        if (!isVisible() || document.hidden) return;
        setCurrentTime((_ytAPI?.getCurrentTime() ?? 0) * 1000 + timing());
      }, 100);
    }

    // prettier-ignore
    this.observer ??= new MutationObserver(this.observerCallback);
    this.observer.disconnect();

    // Force the lyrics tab to be enabled at all times.
    const header = await waitForElement<HTMLElement>(selectors.head);
    if (!_ytAPI) return;
    {
      header.removeAttribute('disabled');
      tabStates[header.ariaSelected ?? 'false']();
    }

    this.observer.observe(header, { attributes: true });
    header.removeAttribute('disabled');
  },

  async start(ctx: RendererContext<SyncedLyricsPluginConfig>) {
    netFetch = ctx.ipc.invoke.bind(ctx.ipc, 'synced-lyrics:fetch');
    detectLanguage = ctx.ipc.invoke.bind(
      ctx.ipc,
      'synced-lyrics:detect-language',
    );
    romanizeJapanese = ctx.ipc.invoke.bind(
      ctx.ipc,
      'synced-lyrics:romanize-japanese',
    );
    romanizeInMain = ctx.ipc.invoke.bind(ctx.ipc, 'synced-lyrics:romanize');
    translateInMain = ctx.ipc.invoke.bind(ctx.ipc, 'synced-lyrics:translate');
    askSong = ctx.ipc.invoke.bind(ctx.ipc, 'synced-lyrics:ask-song');

    setConfig(await ctx.getConfig());
    setupTranslation();

    ctx.ipc.on('synced-lyrics:adjust-output', async () => {
      const key = outputKey();
      const ms = (await ctx.ipc.invoke(
        'synced-lyrics:ask-timing',
        key ? outputOffset() : null,
      )) as number | null;
      if (key && ms !== null && this.unwatchOutput) {
        await ctx.setConfig({ outputOffsetsMs: { [key]: ms } });
      }
    });

    // A shared channel: remove only this plugin's listener on stop.
    window.ipcRenderer.on('peard:update-song-info', onSongInfo);

    // For the API server. Plain copies: the store's proxies can't leave the page.
    window.getSyncedLyrics = () => {
      const { provider, current } = lyricsStore;
      if (current.state !== 'done' || !current.data) return null;
      const { title, artists, lyrics, lines } = current.data;
      return {
        provider,
        title,
        artists: [...artists],
        lines:
          lines?.map(({ timeInMs, duration, text }) => ({
            timeMs: timeInMs,
            // The last line has no end: it lasts until the song does
            durationMs: Number.isFinite(duration) ? duration : null,
            text,
          })) ?? null,
        plain: lyrics ?? null,
      };
    };
  },

  stop(ctx) {
    window.ipcRenderer.off('peard:update-song-info', onSongInfo);
    ctx.ipc.removeAllListeners('synced-lyrics:adjust-output');
    this.unwatchOutput?.();
    this.unwatchOutput = undefined;
    clearInterval(this.updateTimestampInterval);
    this.updateTimestampInterval = undefined;
    this.observer?.disconnect();
    _ytAPI?.removeEventListener('videodatachange', this.videoDataChange);
    _ytAPI = null;
    delete window.getSyncedLyrics;
    disposeReactiveRoot();
  },
});
