import { t } from '@/i18n';
import { getSongInfo } from '@/providers/song-info-front';
import { createPlugin, LoggerPrefix } from '@/utils';

import { findAnimatedCover } from './find';
import { findCanvas, isSignedIn, signIn, signOut } from './spotify';
import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';
import type { Song } from '@/utils/song-match';

export type AnimatedCoversConfig = {
  enabled: boolean;
  apple: boolean;
  // Spotify's Canvas, which comes first where a song has one
  spotify: boolean;
};

let listening = false;
// The cover's box holds its video in a shadow root: the page's first `video` must
// stay the player's
let box: HTMLElement | undefined;
let video: HTMLVideoElement | undefined;
let shown: { id: string } | undefined;
let again: (() => void) | undefined;
let observer: MutationObserver | undefined;

const clear = () => {
  shown = undefined;
  video?.pause();
  box?.remove();
  box = undefined;
  video = undefined;
};

const play = () => {
  if (video?.paused && box?.isConnected) video.play().catch(() => {});
};

export default createPlugin({
  name: () => t('plugins.animated-covers.name'),
  description: () => t('plugins.animated-covers.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    apple: true,
    spotify: false,
  } as AnimatedCoversConfig,
  menu: async ({ getConfig, setConfig, window, refresh }) => {
    const saved = await getConfig();
    const signedIn = await isSignedIn();
    return [
      {
        label: t('plugins.animated-covers.menu.apple'),
        type: 'checkbox',
        checked: saved.apple,
        click({ checked }) {
          setConfig({ apple: checked });
        },
      },
      {
        label: t('plugins.animated-covers.menu.spotify'),
        type: 'checkbox',
        checked: saved.spotify && signedIn,
        async click({ checked }) {
          const spotify = checked && (signedIn || (await signIn(window)));
          setConfig({ spotify });
          refresh();
        },
      },
      {
        label: t('plugins.animated-covers.menu.sign-out'),
        visible: signedIn,
        async click() {
          await signOut();
          setConfig({ spotify: false });
          refresh();
        },
      },
    ];
  },
  stylesheets: [style],
  backend: {
    // Canvases go by song; Apple's covers by album, which its songs share
    found: new Map<string, Promise<string | undefined>>(),
    start({ ipc, getConfig }) {
      const once = (
        key: string,
        find: (song: Song) => Promise<string | undefined>,
        song: Song,
      ) => {
        const known = this.found.get(key);
        if (known) return known;
        const asked = find(song).catch((error: unknown) => {
          console.warn(LoggerPrefix, 'No animated cover:', error);
          this.found.delete(key);
          return undefined;
        });
        this.found.set(key, asked);
        return asked;
      };
      ipc.handle('animated-covers:find', async (song: Song) => {
        const { apple, spotify } = await getConfig();
        const { artist, title, album } = song;
        return (
          (spotify &&
            (await once(`${artist}\n${title}\ncanvas`, findCanvas, song))) ||
          (apple &&
            (await once(
              `${artist}\n${album || title}`,
              findAnimatedCover,
              song,
            ))) ||
          undefined
        );
      });
    },
    stop({ ipc }) {
      ipc.removeHandler('animated-covers:find');
    },
  },
  renderer: {
    onConfigChange() {
      clear();
      again?.();
    },
    onPlayerApiReady(api: MusicPlayer, { ipc }) {
      const layout = document.querySelector('ytmusic-app-layout');
      const visible = () =>
        !document.hidden &&
        !document.body.hasAttribute('hide-cover-song') &&
        layout?.hasAttribute('player-page-open');
      const show = async () => {
        if (again !== show) return;
        const id = api.getVideoData()?.video_id;
        if (!id) return clear();
        if (!visible()) {
          if (shown?.id !== id) clear();
          else video?.pause();
          return;
        }
        if (shown?.id === id) return play();
        const { videoId, title, artist, album } = getSongInfo();
        if (videoId !== id) return;
        // Keep the clip for another track on the same album, but don't show
        // the previous cover while the lookup runs.
        video?.pause();
        box?.remove();
        const request = { id };
        shown = request;
        const file = (await ipc.invoke('animated-covers:find', {
          title,
          artist,
          album,
        } satisfies Song)) as string | undefined;
        // A provider change can start another lookup for the same song.
        if (shown !== request) return;
        if (!visible() || api.getVideoData()?.video_id !== id) return clear();
        const cover = document.querySelector('ytmusic-player #song-image');
        if (!file || !cover) {
          video = undefined;
          box = undefined;
          return;
        }
        if (box && video?.src === file) {
          cover.append(box);
          return play();
        }
        const next = Object.assign(document.createElement('video'), {
          src: file,
          muted: true,
          loop: true,
          playsInline: true,
        });
        next.style.cssText = 'width:100%;height:100%;object-fit:cover';
        const host = document.createElement('div');
        host.className = 'rien-animated-cover';
        host.attachShadow({ mode: 'open' }).append(next);
        // The still cover stays under it until the first picture is there
        next.addEventListener('playing', () => {
          host.classList.add('ready');
        });
        next.addEventListener('error', () => host.remove());
        video = next;
        box = host;
        cover.append(host);
        play();
      };
      again = show;
      // The shared song channel outlives the plugin. Subscribe only once.
      if (!listening) {
        ipc.on('peard:update-song-info', () => {
          if (again) setTimeout(again);
        });
        listening = true;
      }
      observer = new MutationObserver(show);
      observer.observe(document.body, { attributeFilter: ['hide-cover-song'] });
      if (layout) {
        observer.observe(layout, { attributeFilter: ['player-page-open'] });
      }
      document.addEventListener('visibilitychange', show);
      show();
    },
    stop() {
      if (again) document.removeEventListener('visibilitychange', again);
      again = undefined;
      observer?.disconnect();
      observer = undefined;
      clear();
    },
  },
});
