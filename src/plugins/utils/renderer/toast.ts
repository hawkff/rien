import type { AppElement } from '@/types/queue';

/** Shows a message in the site's own toast */
export const showToast = (message: string) =>
  document.querySelector<AppElement>('ytmusic-app')?.handleAddToToastAction?.({
    addToToastAction: {
      item: {
        notificationTextRenderer: {
          successResponseText: { simpleText: message },
        },
      },
    },
  });
