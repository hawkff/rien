import prompt from 'custom-electron-prompt';

import { t } from '@/i18n';
import promptOptions from '@/providers/prompt-options';
import { createPlugin } from '@/utils';

import style from './style.css?inline';

// Home and the guide, found by the site's own element or icon names, which are
// the same in every language
const parts = {
  'mood-chips': 'ytmusic-browse-response ytmusic-chip-cloud-renderer',
  'taste-builder': 'ytmusic-tastebuilder-shelf-renderer',
  'home-background': '.immersive-background',
  'explore': 'TAB_EXPLORE',
  'sign-in': 'ytmusic-guide-signin-promo-renderer',
  'gradients': '.background-gradient',
  'logo': 'ytmusic-logo',
  // Its space goes to the page: see the style sheet
  'sidebar': '#mini-guide, #mini-guide-background',
  // Only while it floats: see the style sheet
  'floating-player': 'ytmusic-player',
} as const;
type Part = keyof typeof parts;

// Buttons and texts of the player bar, the newer one and the older one
const playerParts = {
  'like':
    'like-button-view-model, dislike-button-view-model, ytmusic-player-bar #like-button-renderer',
  'shuffle': '.ytmusicPlayerControlsShuffleButton, ytmusic-player-bar .shuffle',
  'repeat':
    '.ytmusicPlayerControlsRepeatButton, .ytmusicPlayerControlsLoopButton, ytmusic-player-bar .repeat',
  'volume':
    '.ytMusicMiniPlayerVolumeWrapper, ytmusic-player-bar .volume, ytmusic-player-bar #volume-slider',
  'time': '.ytMusicMiniPlayerTimeInfo, ytmusic-player-bar .time-info',
  'menu':
    '.ytMusicMiniPlayerMenuButton, ytmusic-player-bar .middle-controls-buttons > .menu',
} as const;
type PlayerPart = keyof typeof playerParts;

// Entries of the site's menus, by their icon
const menuIcons = {
  'start-mix': 'MIX',
  'play-next': 'QUEUE_PLAY_NEXT',
  'add-to-queue': 'ADD_TO_REMOTE_QUEUE',
  'save-to-playlist': 'ADD_TO_PLAYLIST',
  'go-to-album': 'ALBUM',
  'go-to-artist': 'ARTIST',
  'credits': 'PEOPLE_GROUP',
  'share': 'SHARE',
  'not-interested': 'NOT_INTERESTED',
  'report': 'FLAG',
  'stats': 'INSERT_CHART_OUTLINED',
} as const;
type MenuEntry = keyof typeof menuIcons;

export type HidePagePartsConfig = {
  enabled: boolean;
  parts: Partial<Record<Part, boolean>>;
  player: Partial<Record<PlayerPart, boolean>>;
  menu: Partial<Record<MenuEntry, boolean>>;
  // Words in the titles of the shelves to hide
  shelves: string[];
};

type SiteElement = HTMLElement & {
  data?: { icon?: { iconType?: string } };
};

const hide = (selector: string, hidden: (element: SiteElement) => boolean) => {
  for (const element of document.querySelectorAll<SiteElement>(selector)) {
    element.toggleAttribute('rien-hidden', hidden(element));
  }
};

let config: HidePagePartsConfig | undefined;
let observer: MutationObserver | undefined;
let frame = 0;

const update = (): void => {
  const on = config;
  const home = location.pathname === '/';
  // The library has chips too, which are its tabs
  hide(parts['mood-chips'], () => !!on?.parts['mood-chips'] && home);
  hide(parts['taste-builder'], () => !!on?.parts['taste-builder']);
  hide(parts['home-background'], () => !!on?.parts['home-background']);
  hide(parts['sign-in'], () => !!on?.parts['sign-in']);
  hide(parts.gradients, () => !!on?.parts.gradients);
  hide(parts.logo, () => !!on?.parts.logo);
  hide(parts.sidebar, () => !!on?.parts.sidebar);
  document.body.toggleAttribute('rien-no-sidebar', !!on?.parts.sidebar);
  document.body.toggleAttribute(
    'rien-no-floating-player',
    !!on?.parts['floating-player'],
  );
  for (const [key, selector] of Object.entries(playerParts)) {
    hide(selector, () => !!on?.player[key as PlayerPart]);
  }
  hide(
    'ytmusic-guide-entry-renderer[is-primary]',
    ({ data }) => !!on?.parts.explore && data?.icon?.iconType === parts.explore,
  );
  const words = on?.shelves.map((word) => word.toLowerCase()) ?? [];
  hide('ytmusic-browse-response ytmusic-carousel-shelf-renderer', (shelf) => {
    const title = shelf
      .querySelector('ytmusic-carousel-shelf-basic-header-renderer .title')
      ?.textContent?.toLowerCase();
    return !!title && home && words.some((word) => title.includes(word));
  });
  const icons = Object.entries(menuIcons)
    .filter(([key]) => on?.menu[key as MenuEntry])
    .map(([, icon]) => icon as string);
  hide('ytmusic-menu-popup-renderer tp-yt-paper-listbox > *', ({ data }) =>
    icons.includes(data?.icon?.iconType ?? ''),
  );
};

export default createPlugin({
  name: () => t('plugins.hide-page-parts.name'),
  description: () => t('plugins.hide-page-parts.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: {
    enabled: false,
    parts: {},
    player: {},
    menu: {},
    shelves: [],
  } as HidePagePartsConfig,
  stylesheets: [style],
  menu: async ({ getConfig, setConfig, window }) => {
    const saved = await getConfig();
    const checkboxes = (group: 'parts' | 'player' | 'menu', keys: string[]) =>
      keys.map((key): Electron.MenuItemConstructorOptions => ({
        label: t(`plugins.hide-page-parts.${group}.${key}`),
        type: 'checkbox',
        checked: !!(saved[group] as Record<string, boolean>)[key],
        click({ checked }) {
          setConfig({ [group]: { [key]: checked } });
        },
      }));
    return [
      ...checkboxes('parts', Object.keys(parts)),
      {
        label: t('plugins.hide-page-parts.shelves.label'),
        async click() {
          const words = await prompt(
            {
              title: t('plugins.hide-page-parts.shelves.label'),
              label: t('plugins.hide-page-parts.shelves.prompt'),
              type: 'input',
              value: (await getConfig()).shelves.join(', '),
              width: 500,
              ...promptOptions(),
            },
            window,
          );
          if (typeof words !== 'string') return;
          setConfig({
            shelves: words
              .split(',')
              .map((word) => word.trim())
              .filter(Boolean),
          });
        },
      },
      {
        label: t('plugins.hide-page-parts.player.label'),
        submenu: checkboxes('player', Object.keys(playerParts)),
      },
      {
        label: t('plugins.hide-page-parts.menu.label'),
        submenu: checkboxes('menu', Object.keys(menuIcons)),
      },
    ];
  },
  renderer: {
    async onPlayerApiReady(_, { getConfig }) {
      config = await getConfig();
      observer = new MutationObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);
      });
      for (const root of document.querySelectorAll(
        '#browse-page, #guide, #mini-guide, ytmusic-popup-container, ytmusic-player-bar, ytmusic-miniplayer',
      )) {
        observer.observe(root, { childList: true, subtree: true });
      }
      update();
    },
    onConfigChange(newConfig) {
      config = newConfig;
      update();
    },
    stop() {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      config = undefined;
      update();
    },
  },
});
