import type { MusicPlayerAppElement } from '@/types/music-player-app-element';
import type { QueueElement } from '@/types/queue';

export type InsertPosition = 'INSERT_AT_END' | 'INSERT_AFTER_CURRENT_VIDEO';

/** Adds songs to the queue as the site's own menu does */
export const addToQueue = (
  videoIds: string | string[],
  queueInsertPosition: string,
) => {
  const queue = document.querySelector<QueueElement>('#queue');
  const app = document.querySelector<MusicPlayerAppElement>('ytmusic-app');
  if (!app) return;

  const store = queue?.queue.store.store;
  if (!store) return;

  return app.networkManager
    .fetch('/music/get_queue', {
      queueContextParams: store.getState().queue.queueContextParams,
      queueInsertPosition,
      videoIds: Array.isArray(videoIds) ? videoIds : [videoIds],
    })
    .then((result) => {
      if (
        result &&
        typeof result === 'object' &&
        'queueDatas' in result &&
        Array.isArray(result.queueDatas)
      ) {
        const queueItems = store.getState().queue.items;
        const queueItemsLength = queueItems.length ?? 0;
        queue?.dispatch({
          type: 'ADD_ITEMS',
          payload: {
            nextQueueItemId: store.getState().queue.nextQueueItemId,
            index:
              queueInsertPosition === 'INSERT_AFTER_CURRENT_VIDEO'
                ? queueItems.findIndex(
                    (it) =>
                      (
                        it.playlistPanelVideoRenderer ||
                        it.playlistPanelVideoWrapperRenderer?.primaryRenderer
                          .playlistPanelVideoRenderer
                      )?.selected,
                  ) + 1 || queueItemsLength
                : queueItemsLength,
            // What the user chose, which Music Together passes on
            insertPosition: queueInsertPosition,
            items: result.queueDatas
              .map((it) =>
                typeof it === 'object' && it && 'content' in it
                  ? it.content
                  : null,
              )
              .filter(Boolean),
            shuffleEnabled: false,
            shouldAssignIds: true,
          },
        });
      }
    });
};
