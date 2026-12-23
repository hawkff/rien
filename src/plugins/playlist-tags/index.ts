import prompt from 'custom-electron-prompt';

import { t } from '@/i18n';
import { addMenuItem, menuTarget } from '@/plugins/utils/renderer';
import promptOptions from '@/providers/prompt-options';
import { createPlugin } from '@/utils';

import style from './style.css?inline';
import { allTags, hasTag, readTags } from './tags';

export type PlaylistTagsConfig = {
  enabled: boolean;
  // Tags by playlist ID
  tags: Record<string, string[]>;
};

type Card = HTMLElement & {
  data?: {
    navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
  };
};

const idOf = (browseId?: string) => browseId?.replace(/^VL/, '');

let tags: Record<string, string[]> = {};
let chosen: string | undefined;
let bar: HTMLElement | undefined;
let observer: MutationObserver | undefined;
let frame = 0;
let removeItem: (() => void) | undefined;

// The library's playlists, with a row of tags above them
const update = (): void => {
  const library = /^\/library(\/playlists)?$/.test(location.pathname);
  const grid = library
    ? document.querySelector('#browse-page ytmusic-grid-renderer')
    : null;
  const known = allTags(tags);
  if (chosen && !known.includes(chosen)) chosen = undefined;
  const names = [undefined, ...known];
  if (!grid || known.length === 0) {
    bar?.remove();
    bar = undefined;
  } else {
    bar ??= Object.assign(document.createElement('div'), {
      className: 'rien-playlist-tags',
    });
    const wanted = JSON.stringify([names, chosen]);
    if (bar.dataset.shows !== wanted) {
      bar.dataset.shows = wanted;
      bar.replaceChildren(
        ...names.map((tag) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = tag ?? t('plugins.playlist-tags.all');
          button.ariaPressed = String(tag === chosen);
          button.addEventListener('click', () => {
            chosen = tag;
            update();
          });
          return button;
        }),
      );
    }
    if (grid.previousElementSibling !== bar) grid.before(bar);
  }
  for (const card of document.querySelectorAll<Card>(
    '#browse-page ytmusic-grid-renderer ytmusic-two-row-item-renderer',
  )) {
    const id = idOf(card.data?.navigationEndpoint?.browseEndpoint?.browseId);
    card.toggleAttribute(
      'rien-other-tag',
      !!grid && chosen !== undefined && !hasTag(tags[id ?? ''], chosen),
    );
  }
};

export default createPlugin({
  name: () => t('plugins.playlist-tags.name'),
  description: () => t('plugins.playlist-tags.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, tags: {} } as PlaylistTagsConfig,
  stylesheets: [style],
  backend: {
    start({ ipc, window }) {
      ipc.handle('playlist-tags:edit', (current: string[], known: string[]) =>
        prompt(
          {
            title: t('plugins.playlist-tags.name'),
            label: known.length
              ? t('plugins.playlist-tags.prompt-known', {
                  tags: known.join(', '),
                })
              : t('plugins.playlist-tags.prompt'),
            type: 'input',
            value: current.join(', '),
            width: 500,
            ...promptOptions(),
          },
          window,
        ),
      );
    },
    stop({ ipc }) {
      ipc.removeHandler('playlist-tags:edit');
    },
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig, setConfig, ipc }) {
      tags = (await getConfig()).tags;
      removeItem = addMenuItem(
        'M21.4 11.6 12.4 2.6A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .5.2 1 .6 1.4l9 9a2 2 0 0 0 2.8 0l7-7a2 2 0 0 0 0-2.8zM5.5 7A1.5 1.5 0 1 1 7 5.5 1.5 1.5 0 0 1 5.5 7z',
        (menu) => {
          const { videoId, playlistId } = menuTarget(menu);
          if (videoId || !playlistId) return undefined;
          const own = tags[playlistId] ?? [];
          return own.length
            ? t('plugins.playlist-tags.menu-tagged', { tags: own.join(', ') })
            : t('plugins.playlist-tags.menu');
        },
        async (menu) => {
          const { playlistId } = menuTarget(menu);
          if (!playlistId) return;
          const text = (await ipc.invoke(
            'playlist-tags:edit',
            tags[playlistId] ?? [],
            allTags(tags),
          )) as string | null;
          if (text === null) return;
          tags = { ...tags, [playlistId]: readTags(text) };
          setConfig({ tags: tags });
          update();
        },
      );
      observer = new MutationObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);
      });
      const page = document.querySelector('#browse-page');
      if (page) observer.observe(page, { childList: true, subtree: true });
      update();
    },
    stop() {
      removeItem?.();
      observer?.disconnect();
      cancelAnimationFrame(frame);
      tags = {};
      update();
    },
  },
});
