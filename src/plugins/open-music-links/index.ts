import { clipboard } from 'electron';

import { t } from '@/i18n';
import { showToast } from '@/plugins/utils/renderer';
import { appStore } from '@/providers/player-bar';
import { addToQueue, songOf } from '@/providers/queue';
import { findPage, findSongId } from '@/providers/site-search';
import { createPlugin } from '@/utils';

import { isShortLink, readLink } from './link';
import { type Found, readMusicLink } from './read';

import type { MusicPlayerAppElement } from '@/types/music-player-app-element';

let read: ((link: string) => Promise<Found | undefined>) | undefined;
// The link opened last: an earlier playlist that still loads stops for it
let current: object | undefined;

const say = (key: string, values: Record<string, string | number> = {}) =>
  showToast(t(`plugins.open-music-links.toast.${key}`, values));

const play = (videoId: string) =>
  document.querySelector('ytmusic-app')?.dispatchEvent(
    new CustomEvent('yt-navigate', {
      bubbles: true,
      composed: true,
      detail: { endpoint: { watchEndpoint: { videoId } } },
    }),
  );

// The site empties the queue for a song first: what is added before that is lost
const isPlaying = async (videoId: string) => {
  for (let wait = 0; wait < 20_000; wait += 250) {
    const items = appStore()?.getState().queue.items ?? [];
    if (items.some((item) => songOf(item)?.videoId === videoId)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};

const openPlaylist = async (
  { title, songs }: Extract<Found, { kind: 'playlist' }>,
  own: object,
) => {
  let found = 0;
  // A few searches at a time, in the playlist's order
  for (let at = 0; at < songs.length; at += 4) {
    const ids = (
      await Promise.all(
        songs
          .slice(at, at + 4)
          .map((song) => findSongId(song).catch((): undefined => undefined)),
      )
    ).filter((id) => id !== undefined);
    if (current !== own) return;
    if (!ids.length) continue;
    if (found === 0) {
      play(ids[0]);
      await isPlaying(ids[0]);
      if (current !== own) return;
      ids.shift();
      found++;
    }
    if (ids.length) await addToQueue(ids, 'INSERT_AT_END');
    found += ids.length;
  }
  if (found) say('playlist', { title, found, all: songs.length });
  else say('not-found');
};

const open = async (link: string) => {
  const own = {};
  current = own;
  const { service, kind } = readLink(link) ?? {};
  if (service === 'tidal' && kind === 'playlist') {
    say('tidal-playlist');
    return;
  }
  say('searching');
  try {
    const found = await read?.(link);
    if (current !== own) return;
    if (!found) {
      say('not-found');
      return;
    }
    if (found.kind === 'playlist') {
      await openPlaylist(found, own);
      return;
    }
    if (found.kind === 'song') {
      const id = await findSongId(found.song);
      if (current !== own) return;
      if (id) play(id);
      else say('not-found');
      return;
    }
    const page = await findPage(
      found.artist,
      found.kind === 'album' ? found.title : undefined,
    );
    if (current !== own) return;
    if (page) {
      document
        .querySelector<MusicPlayerAppElement>('ytmusic-app')
        ?.navigate(page);
    } else say('not-found');
  } catch (error) {
    console.warn('Could not open the link:', error);
    if (current === own) say('not-found');
  }
};

const isMusicLink = (text: string) => !!readLink(text) || isShortLink(text);

// In the search box, or anywhere that text can't go
const onPaste = (event: ClipboardEvent) => {
  const target = event.target;
  const box =
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea'));
  if (box && !target.closest('ytmusic-search-box')) return;
  const text = event.clipboardData?.getData('text/plain') ?? '';
  if (!isMusicLink(text)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  open(text);
};
const onDragOver = (event: DragEvent) => {
  if (event.dataTransfer?.types.includes('text/uri-list')) {
    event.preventDefault();
  }
};
const onDrop = (event: DragEvent) => {
  const text =
    event.dataTransfer?.getData('text/uri-list').split('\n')[0] ?? '';
  if (!isMusicLink(text)) return;
  event.preventDefault();
  open(text);
};

export default createPlugin({
  name: () => t('plugins.open-music-links.name'),
  description: () => t('plugins.open-music-links.description'),
  restartNeeded: false,
  config: { enabled: false },
  menu: ({ window }) => [
    {
      label: t('plugins.open-music-links.menu'),
      async click() {
        const text = await clipboard.readText();
        window.webContents.send('open-music-links:open', text);
      },
    },
  ],
  backend: {
    start({ ipc }) {
      ipc.handle('open-music-links:read', (link: string) =>
        readMusicLink(link),
      );
    },
    stop({ ipc }) {
      ipc.removeHandler('open-music-links:read');
    },
  },
  renderer: {
    onPlayerApiReady(_, { ipc }) {
      read = (link) =>
        ipc.invoke('open-music-links:read', link) as Promise<Found | undefined>;
      // One from before the plugin was last turned off
      ipc.removeAllListeners('open-music-links:open');
      ipc.on('open-music-links:open', (text: string) => {
        if (!read) return;
        if (isMusicLink(text)) open(text);
        else say('no-link');
      });
      window.addEventListener('paste', onPaste, true);
      window.addEventListener('dragover', onDragOver);
      window.addEventListener('drop', onDrop);
    },
    stop() {
      read = undefined;
      current = undefined;
      window.removeEventListener('paste', onPaste, true);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    },
  },
});
