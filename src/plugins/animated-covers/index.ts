import { t } from '@/i18n';
import { getSongInfo } from '@/providers/song-info-front';
import { createPlugin, LoggerPrefix } from '@/utils';

import { findAnimatedCover } from './find';
import style from './style.css?inline';

import type { MusicPlayer } from '@/types/music-player';
import type { Song } from '@/utils/song-match';

let running = false;
// The cover's box holds its video in a shadow root: the page's first `video` must
// stay the player's
let box: HTMLElement | undefined;
let video: HTMLVideoElement | undefined;
let shown: string | undefined;
let observer: MutationObserver | undefined;

// Plays only while it can be seen
const playOrPause = () => {
  if (!video) return;
  const visible =
    !document.hidden &&
    !!document
      .querySelector('ytmusic-app-layout')
      ?.hasAttribute('player-page-open') &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  config: { enabled: false },
  stylesheets: [style],
  backend: {
    // By artist and album: an album's songs share the cover
    found: new Map<string, Promise<string | undefined>>(),
    start({ ipc }) {
      ipc.handle('animated-covers:find', (song: Song) => {
        const key = `${song.artist}\n${song.album || song.title}`;
        const known = this.found.get(key);
        if (known) return known;
        const asked = findAnimatedCover(song).catch((error: unknown) => {
          console.warn(LoggerPrefix, 'No animated cover:', error);
          this.found.delete(key);
          return undefined;
        });
        this.found.set(key, asked);
        return asked;
      });
    },
    stop({ ipc }) {
      ipc.removeHandler('animated-covers:find');
    },
  },
  renderer: {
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
      shown = undefined;
      observer?.disconnect();
      document.removeEventListener('visibilitychange', playOrPause);
      clear();
    },
  },
});
