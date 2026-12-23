import { t } from '@/i18n';
import { showToast } from '@/plugins/utils/renderer';
import { addToQueue } from '@/providers/queue';
import { createPlugin } from '@/utils';

export type PlaylistClicksConfig = {
  enabled: boolean;
  action: 'song' | 'queue';
};

type Row = HTMLElement & {
  data?: { playlistItemData?: { videoId?: string } };
};

let action: PlaylistClicksConfig['action'] = 'song';

const onClick = (event: MouseEvent): void => {
  const target = event.target;
  if (!(target instanceof Element) || event.button !== 0) return;
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (location.pathname !== '/playlist') return;
  const row = target.closest<Row>('ytmusic-responsive-list-item-renderer');
  const videoId = row?.data?.playlistItemData?.videoId;
  if (!row || !videoId) return;
  // The row's play button, or its title, which links to the song
  const button = target.closest('ytmusic-play-button-renderer');
  const title = target.closest('a[href*="watch?v="]');
  if (!button && !title) return;
  // On the song that plays, the button pauses it
  if (row.getAttribute('play-button-state') === 'playing') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (action === 'queue') {
    addToQueue(videoId, 'INSERT_AT_END');
    showToast(t('plugins.playlist-clicks.toast'));
    return;
  }
  // The event the site's own links send
  document.querySelector('ytmusic-app')?.dispatchEvent(
    new CustomEvent('yt-navigate', {
      bubbles: true,
      composed: true,
      detail: { endpoint: { watchEndpoint: { videoId } } },
    }),
  );
};

export default createPlugin({
  name: () => t('plugins.playlist-clicks.name'),
  description: () => t('plugins.playlist-clicks.description'),
  restartNeeded: false,
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the cast sets the config type that createPlugin infers
  config: { enabled: false, action: 'song' } as PlaylistClicksConfig,
  menu: async ({ getConfig, setConfig }) => {
    const config = await getConfig();
    return (['song', 'queue'] as const).map((choice) => ({
      label: t(`plugins.playlist-clicks.menu.${choice}`),
      type: 'radio',
      checked: config.action === choice,
      click() {
        setConfig({ action: choice });
      },
    }));
  },
  renderer: {
    async start({ getConfig }) {
      action = (await getConfig()).action;
      window.addEventListener('click', onClick, true);
    },
    onConfigChange(config) {
      action = config.action;
    },
    stop() {
      window.removeEventListener('click', onClick, true);
    },
  },
});
