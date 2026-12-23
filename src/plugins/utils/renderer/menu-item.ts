import { getSongMenu } from '@/providers/dom-elements';

import { ElementFromHtml } from './html';

type MenuEntry = HTMLElement & {
  data?: {
    icon?: { iconType?: string };
    serviceEndpoint?: {
      queueAddEndpoint?: {
        queueTarget?: { videoId?: string; playlistId?: string };
      };
    };
  };
};

/** What the open menu is about, as its Add to queue names it */
export const menuTarget = (menu: HTMLElement) =>
  Array.from(menu.children as HTMLCollectionOf<MenuEntry>)
    .map(
      ({ data }) => data?.serviceEndpoint?.queueAddEndpoint?.queueTarget ?? {},
    )
    .find(({ videoId, playlistId }) => videoId || playlistId) ?? {};

/**
 * Puts an item on top of the site's menu each time one opens. `label` gives its
 * text for that menu, or undefined to leave the item out. Returns the removal.
 */
export const addMenuItem = (
  icon: string,
  label: (menu: HTMLElement) => string | undefined,
  onClick: (menu: HTMLElement) => void,
) => {
  const item = ElementFromHtml(
    `<div class="style-scope menu-item ytmusic-menu-popup-renderer" role="menuitem" tabindex="-1">
      <a class="yt-simple-endpoint style-scope ytmusic-menu-navigation-item-renderer" id="navigation-endpoint" tabindex="-1">
        <div class="icon ytmd-menu-item style-scope ytmusic-menu-navigation-item-renderer">
          <svg viewBox="0 0 24 24" fill="currentColor" style="display:block;width:100%;height:100%;pointer-events:none"><path d="${icon}"/></svg>
        </div>
        <div class="text style-scope ytmusic-menu-navigation-item-renderer"></div>
      </a>
    </div>`,
  );
  const text = item.querySelector('.text')!;
  let shown: HTMLElement | undefined;
  const run = () => {
    const menu = shown;
    if (!menu) return;
    menu
      .closest<HTMLElement & { close?: () => void }>('tp-yt-iron-dropdown')
      ?.close?.();
    onClick(menu);
  };
  item.addEventListener('click', run);
  item.addEventListener('keydown', ({ key }) => {
    if (key === 'Enter' || key === ' ') run();
  });
  const place = () => {
    const menu = getSongMenu();
    const wanted = menu?.offsetParent ? label(menu) : undefined;
    if (!menu || wanted === undefined) {
      item.remove();
      shown = undefined;
      return;
    }
    shown = menu;
    if (text.textContent !== wanted) text.textContent = wanted;
    if (item.parentElement !== menu) menu.prepend(item);
  };
  // The site fills one menu anew each time, so its entries' data tells which
  // menu it is only after they changed
  const observer = new MutationObserver((changes) => {
    if (changes.some(({ target }) => !item.contains(target))) place();
  });
  const container = document.querySelector('ytmusic-popup-container');
  if (container) {
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-hidden', 'style'],
    });
  }
  return () => {
    observer.disconnect();
    item.remove();
  };
};

/** Seconds as the player shows them */
export const clock = (seconds: number) => {
  const whole = Math.floor(seconds);
  const parts = [Math.floor(whole / 60) % 60, whole % 60];
  const hours = Math.floor(whole / 3600);
  return [
    ...(hours ? [hours, String(parts[0]).padStart(2, '0')] : [parts[0]]),
    String(parts[1]).padStart(2, '0'),
  ].join(':');
};
