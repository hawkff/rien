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

let running = false;
// The cover's box holds its video in a shadow root: the page's first `video` must
// stay the player's
let box: HTMLElement | undefined;
let video: HTMLVideoElement | undefined;
let shown: string | undefined;
let again: (() => void) | undefined;
let observer: MutationObserver | undefined;

// Plays only while it can be seen. With Reduce Motion on too: a moving cover is
// what this was turned on for.
const playOrPause = () => {
  if (!video) return;
  const visible =
    !document.hidden &&
    !!document
      .querySelector('ytmusic-app-layout')
      ?.hasAttribute('player-page-open');
  if (visible) video.play().catch(() => {});
  else video.pause();
};
const clear = () => {
  box?.remove();
  box = undefined;
  video = undefined;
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
      shown = undefined;
      again?.();
    },
    onPlayerApiReady(api: MusicPlayer, { ipc }) {
      const show = async () => {
        const id = api.getVideoData()?.video_id;
        const { videoId, title, artist, album } = getSongInfo();
        if (!running || !id || videoId !== id || shown === id) return;
        shown = id;
        const file = (await ipc.invoke('animated-covers:find', {
          title,
          artist,
          album,
        } satisfies Song)) as string | undefined;
        // The next song may have started, or the plugin stopped
        if (shown !== id) return;
        if (video?.src === file) return;
        clear();
        const cover = document.querySelector('ytmusic-player #song-image');
        if (!file || !cover) return;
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
        playOrPause();
      };
      again = show;
      running = true;
      // The song's info comes a little after the song
      ipc.on('peard:update-song-info', () => setTimeout(show));
      show();
      observer = new MutationObserver(playOrPause);
      const layout = document.querySelector('ytmusic-app-layout');
      if (layout) {
        observer.observe(layout, {
          attributes: true,
          attributeFilter: ['player-page-open'],
        });
      }
      document.addEventListener('visibilitychange', playOrPause);
    },
    stop() {
      running = false;
      again = undefined;
      shown = undefined;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', playOrPause);
      clear();
    },
  },
});
