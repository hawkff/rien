import { t } from '@/i18n';
import { createPlugin } from '@/utils';
import { h } from '@/utils/editor-elements';

import { createFeed } from './feed';
import style from './style.css?inline';

import type { MusicPlayerAppElement } from '@/types/music-player-app-element';

const mount = () => {
  const title = t('plugins.subscriptions-feed.name');
  const status = h('p', { role: 'status' });
  const list = h('div', { className: 'releases' });
  const refresh = h('button', {
    type: 'button',
    textContent: t('plugins.subscriptions-feed.refresh'),
  });
  const panel = h(
    'section',
    { className: 'rien-feed', popover: 'auto', ariaLabel: title },
    h('header', {}, h('h2', { textContent: title }), refresh),
    status,
    list,
  );
  const button = h('button', {
    type: 'button',
    className: 'rien-feed-button',
    title,
    ariaLabel: title,
    popoverTargetElement: panel,
  });
  button.innerHTML =
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10M4 7h16"/><rect x="2" y="11" width="20" height="10" rx="2"/><path d="m11 14 3 2-3 2z" fill="currentColor"/></svg>';
  document.body.append(panel);
  const place = () => {
    const nav = document.querySelector('ytmusic-nav-bar #right-content');
    if (!nav || button.parentElement === nav) return;
    watcher.disconnect();
    nav.prepend(button);
    watcher.observe(nav.closest('ytmusic-nav-bar') ?? nav, {
      childList: true,
      subtree: true,
    });
  };
  const watcher = new MutationObserver(place);
  watcher.observe(document.body, { childList: true, subtree: true });
  place();

  const feed = createFeed();
  const dates = new Intl.DateTimeFormat(
    document.documentElement.lang || undefined,
    { dateStyle: 'medium' },
  );
  let current: AbortController | undefined;
  const load = async (reload: boolean) => {
    const app = document.querySelector<MusicPlayerAppElement>('ytmusic-app');
    const cfg = (window as { ytcfg?: { get?: (key: string) => unknown } })
      .ytcfg;
    list.replaceChildren();
    if (cfg?.get?.('LOGGED_IN') === false) {
      status.textContent = t('plugins.subscriptions-feed.sign-in');
      return;
    }
    const controller = new AbortController();
    current = controller;
    const { signal } = controller;
    status.textContent = t('plugins.subscriptions-feed.loading');
    refresh.disabled = true;
    try {
      if (!app) throw new Error('No music page');
      const { items, failed } = await feed(
        app,
        signal,
        reload,
        (done, total) => {
          status.textContent = t('plugins.subscriptions-feed.progress', {
            done,
            total,
          });
        },
      );
      if (signal.aborted) return;
      status.textContent = failed
        ? t('plugins.subscriptions-feed.partial', { count: failed })
        : items.length
          ? t('plugins.subscriptions-feed.latest')
          : t('plugins.subscriptions-feed.empty');
      const more = h('button', {
        type: 'button',
        className: 'more',
        textContent: t('plugins.subscriptions-feed.more'),
      });
      let at = 0;
      const append = () => {
        const focus = document.activeElement === more;
        const batch = items.slice(at, at + 40);
        let first: HTMLButtonElement | undefined;
        for (const { id, title, artist, published } of batch) {
          const row = h(
            'button',
            { type: 'button', className: 'release', title },
            h('img', {
              alt: '',
              loading: 'lazy',
              referrerPolicy: 'no-referrer',
              src: `https://i.ytimg.com/vi/${id}/default.jpg`,
            }),
            h(
              'span',
              {},
              h('b', { textContent: title }),
              h('span', { textContent: artist }),
            ),
            h('time', {
              dateTime: new Date(published).toISOString(),
              textContent: dates.format(published),
            }),
          );
          row.addEventListener('click', () => {
            panel.hidePopover();
            app.dispatchEvent(
              new CustomEvent('yt-navigate', {
                bubbles: true,
                composed: true,
                detail: { endpoint: { watchEndpoint: { videoId: id } } },
              }),
            );
          });
          first ??= row;
          list.append(row);
        }
        at += batch.length;
        if (at < items.length) list.append(more);
        else more.remove();
        if (focus) first?.focus();
      };
      more.addEventListener('click', append);
      append();
    } catch {
      if (!signal.aborted)
        status.textContent = t('plugins.subscriptions-feed.error');
    } finally {
      if (current === controller) refresh.disabled = false;
    }
  };
  const cancel = () => {
    current?.abort();
    current = undefined;
    refresh.disabled = false;
    list.replaceChildren();
  };
  panel.addEventListener('beforetoggle', (event) => {
    if (event.newState === 'open') load(false);
    else cancel();
  });
  refresh.addEventListener('click', () => load(true));
  return () => {
    cancel();
    watcher.disconnect();
    panel.remove();
    button.remove();
  };
};

export default createPlugin({
  name: () => t('plugins.subscriptions-feed.name'),
  description: () => t('plugins.subscriptions-feed.description'),
  restartNeeded: false,
  config: { enabled: false },
  stylesheets: [style],
  renderer: {
    cleanup: undefined as (() => void) | undefined,
    start() {
      this.cleanup = mount();
    },
    stop() {
      this.cleanup?.();
      this.cleanup = undefined;
    },
  },
});
