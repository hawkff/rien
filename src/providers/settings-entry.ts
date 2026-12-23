import { t } from '@/i18n';

const gear =
  'M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6a.5.5 0 0 0 .1-.7l-2-3.4a.5.5 0 0 0-.6-.2l-2.5 1a7.300 7.300 0 0 0-1.700-1l-.4-2.600a.5.5 0 0 0-.5-.5h-4a.5.5 0 0 0-.5.4l-.4 2.700a7.700 7.700 0 0 0-1.700 1l-2.500-1a.5.5 0 0 0-.6.2l-2 3.400a.5.5 0 0 0 .1.7L4.600 11a7.500 7.500 0 0 0 0 2l-2.100 1.600a.5.5 0 0 0-.1.7l2 3.400c.1.2.4.3.6.2l2.500-1a7.300 7.300 0 0 0 1.700 1l.4 2.600c0 .3.2.5.5.5h4c.2 0 .5-.2.5-.4l.4-2.700a7.700 7.700 0 0 0 1.700-1l2.500 1c.2.1.5 0 .6-.2l2-3.400a.5.5 0 0 0-.1-.7zM12 15.500a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7z';

/** Puts Rien's settings at the end of the site's account menu */
export const addSettingsEntry = () => {
  const container = document.querySelector('ytmusic-popup-container');
  if (!container) return;
  const entry = document.createElement('button');
  entry.type = 'button';
  entry.className = 'rien-settings-entry';
  entry.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${gear}"/></svg>`;
  entry.append(t('main.menu.settings-entry'));
  entry.addEventListener('click', () => {
    entry
      .closest<HTMLElement & { close?: () => void }>('tp-yt-iron-dropdown')
      ?.close?.();
    window.ipcRenderer.send('peard:open-settings');
  });
  const place = () => {
    const sections = document.querySelector(
      'ytmusic-popup-container ytmusic-multi-page-menu-renderer #sections',
    );
    if (sections && sections.lastElementChild !== entry) sections.append(entry);
  };
  new MutationObserver(place).observe(container, {
    childList: true,
    subtree: true,
  });
  place();
};
