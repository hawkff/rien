import { t } from '@/i18n';
import { appStore } from '@/providers/player-bar';
import { createPlugin } from '@/utils';

// The site's own memory of a warning the listener accepted
const accept = (accepted: boolean) => {
  const flags = (
    window as {
      yt?: { config_?: { EXPERIMENT_FLAGS?: Record<string, unknown> } };
    }
  ).yt?.config_?.EXPERIMENT_FLAGS;
  if (flags) flags.music_web_enable_persistent_content_warning_flow = accepted;
  for (const type of ['SET_CONTENT_CHECK_OK', 'SET_RACY_CHECK_OK']) {
    appStore()?.dispatch({ type, payload: accepted });
  }
};

export default createPlugin({
  name: () => t('plugins.skip-content-warnings.name'),
  description: () => t('plugins.skip-content-warnings.description'),
  restartNeeded: false,
  config: { enabled: false },
  renderer: {
    onPlayerApiReady() {
      accept(true);
    },
    stop() {
      accept(false);
    },
  },
});
