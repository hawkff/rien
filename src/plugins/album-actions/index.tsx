import { For } from 'solid-js';
import { render } from 'solid-js/web';

import { t } from '@/i18n';
import { createPlugin } from '@/utils';
import { waitForElement } from '@/utils/wait-for-element';

import { type Action, ActionButton, actions } from './button';

// The songs' own buttons that each action presses
const targets: Record<Action, string> = {
  undislike: '#button-shape-dislike > button[aria-pressed=true]',
  dislike: '#button-shape-dislike > button[aria-pressed=false]',
  like: '#button-shape-like > button[aria-pressed=false]',
  unlike: '#button-shape-like > button[aria-pressed=true]',
};

const findPlaylist = () =>
  document.querySelector('ytmusic-playlist-shelf-renderer') ??
  document.querySelector(':nth-last-child(1 of ytmusic-shelf-renderer)');

export default createPlugin<
  unknown,
  unknown,
  {
    observer?: MutationObserver;
    loadObserver?: MutationObserver;
    changeObserver?: MutationObserver;
    waiting: boolean;
    dispose?: () => void;
    removeButtons(): void;
    onPageChange(): void;
    loadFullList(action: Action, event: MouseEvent): void;
    applyToList(action: Action, loader: HTMLElement): void;
    start(): void;
    stop(): void;
  }
>({
  name: () => t('plugins.album-actions.name'),
  description: () => t('plugins.album-actions.description'),
  restartNeeded: false,
  addedVersion: '3.2.X',
  config: {
    enabled: false,
  },
  renderer: {
    waiting: false,
    start() {
      // Waits for pagechange
      this.onPageChange();
      this.observer = new MutationObserver(() => {
        this.onPageChange();
      });
      this.observer.observe(document.querySelector('#browse-page')!, {
        childList: true,
        subtree: true,
      });
    },
    async onPageChange() {
      if (this.waiting) return;
      this.waiting = true;
      const continuations = await waitForElement<HTMLElement>('#continuations');
      this.waiting = false;

      const playlist = findPlaylist();
      if (!playlist) return;

      // The buttons are drawn anew when a song's own button is pressed
      this.changeObserver?.disconnect();
      this.changeObserver = new MutationObserver(() => {
        this.stop();
        this.start();
      });
      for (const button of playlist.querySelectorAll(
        'yt-button-shape.ytmusic-like-button-renderer',
      )) {
        this.changeObserver.observe(button, { attributes: true });
      }

      const menuParent =
        document.querySelector('#action-buttons')?.parentElement;
      // The page changes many times while it loads: draw the buttons once
      if (!menuParent || document.querySelector('.like-menu')) return;
      this.removeButtons();

      // Once all songs are there, a button shows only if it has songs to act
      // on, colored by their share
      const songs = playlist.querySelectorAll(
        '#button-shape-dislike > button',
      ).length;
      const counted = continuations.children.length === 0 && songs > 0;
      const shares = actions
        .map((action) => ({
          action,
          share: counted
            ? playlist.querySelectorAll(targets[action]).length / songs
            : 0.5,
        }))
        .filter(({ share }) => share > 0);

      const menu = document.createElement('div');
      menu.id = 'ytmd-album-action-buttons';
      menu.className =
        'action-buttons style-scope ytmusic-responsive-header-renderer';
      menuParent.insertBefore(menu, menuParent.lastElementChild);
      this.dispose = render(
        () => (
          <div style={{ 'display': 'flex', 'flex-direction': 'row' }}>
            <For each={shares}>
              {({ action, share }) => (
                <ActionButton
                  action={action}
                  maskSize={`100% ${share * 100}%`}
                  onClick={(event) => this.loadFullList(action, event)}
                />
              )}
            </For>
          </div>
        ),
        menu,
      );
    },
    loadFullList(action, event) {
      event.stopPropagation();
      const loader = document.getElementById('continuations')!;
      this.loadObserver = new MutationObserver(() => {
        this.applyToList(action, loader);
      });
      this.applyToList(action, loader);
      this.loadObserver.observe(loader, {
        attributes: true,
        childList: true,
        subtree: true,
      });
      loader.style.setProperty('top', '0');
      loader.style.setProperty('left', '50%');
      loader.style.setProperty('position', 'absolute');
    },
    applyToList(action, loader) {
      if (loader.children.length > 0) return;
      this.loadObserver?.disconnect();
      findPlaylist()
        ?.querySelectorAll<HTMLElement>(targets[action])
        .forEach((button) => button.click());
    },
    stop() {
      this.observer?.disconnect();
      this.changeObserver?.disconnect();
      this.removeButtons();
    },
    removeButtons() {
      this.dispose?.();
      this.dispose = undefined;
      document.querySelector('#ytmd-album-action-buttons')?.remove();
    },
  },
});
