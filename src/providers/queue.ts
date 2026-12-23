import { appStore } from './player-bar';

import type { QueueItem } from '@/types/datahost-get-state';
import type { MusicPlayerAppElement } from '@/types/music-player-app-element';
import type { QueueElement, StoreAction } from '@/types/queue';

/** What a queue item shows and plays */
export const songOf = (item?: QueueItem) =>
  item?.playlistPanelVideoRenderer ??
  item?.playlistPanelVideoWrapperRenderer?.primaryRenderer
    ?.playlistPanelVideoRenderer;

type Handler = (action: StoreAction) => StoreAction | false | undefined;
const handlers = new Set<Handler>();
let hooked = false;

/**
 * Shows each action of the site's store to `handler` before it runs. It can
 * give another action in its place, or false to leave the action out. Returns
 * the removal.
 */
export const onStoreAction = (handler: Handler) => {
  const store = appStore();
  if (store && !hooked) {
    hooked = true;
    const dispatch = store.dispatch;
    store.dispatch = (first) => {
      let action = first;
      for (const handle of handlers) {
        const changed = handle(action);
        if (changed === false) return;
        action = changed ?? action;
      }
      return dispatch.call(store, action);
    };
  }
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
};

// Songs put in by swapSongs, and the ones they stand in for
const originals = new Map<string, string>();
/** The song that this one stands in for, if it was put in */
export const originalOf = (videoId: string) => originals.get(videoId);

/**
 * The server's order after a shuffle, with the song that plays in its place.
 * The server marks another song as playing, which the page would jump to, and
 * knows nothing of songs put in. A new shuffle starts with the song that plays,
 * or the ones above it would not play.
 */
export const shuffledItems = (
  current: QueueItem,
  items: QueueItem[],
  shuffled: boolean,
  replaced: ReadonlyMap<string, string> = originals,
) => {
  const id = songOf(current)?.videoId ?? '';
  const known = new Set([id, replaced.get(id)]);
  // Once: the queue can hold the song twice
  const place = items.findIndex((item) => known.has(songOf(item)?.videoId));
  const others = items.map((item, index) => {
    if (index === place) return current;
    return songOf(item)?.selected ? deselected(item) : item;
  });
  // A new list's shuffle can come without the song that started it
  if (!shuffled && others.includes(current)) return others;
  return [current, ...others.filter((item) => item !== current)];
};
const deselected = (item: QueueItem): QueueItem => {
  const copy = structuredClone(item);
  const song = songOf(copy);
  if (song) song.selected = false;
  return copy;
};

/** Keeps the song that plays when the queue is shuffled */
export const keepSongOnShuffle = () =>
  onStoreAction(({ type, payload }) => {
    if (type !== 'RESET_SHUFFLE_ITEMS') return undefined;
    const { currentItem, queueItems } = payload as {
      currentItem: QueueItem;
      queueItems: QueueItem[];
    };
    const shuffled = appStore()?.getState().queue.shuffleEnabled ?? false;
    return {
      type,
      payload: {
        currentItem,
        queueItems: shuffledItems(currentItem, queueItems, shuffled),
      },
    };
  });

const insert = async (
  videoIds: string[],
  position: string,
  at: (items: QueueItem[]) => number,
) => {
  const app = document.querySelector<MusicPlayerAppElement>('ytmusic-app');
  const store = appStore();
  if (!app || !store) return false;
  const answer = await app.networkManager.fetch<
    { queueDatas?: { content?: QueueItem }[] },
    object
  >('/music/get_queue', {
    queueContextParams: store.getState().queue.queueContextParams,
    queueInsertPosition: position,
    videoIds,
  });
  const items = answer?.queueDatas?.flatMap(({ content }) => content ?? []);
  if (!items?.length) return false;
  const { queue } = store.getState();
  const index = at(queue.items);
  if (index < 0) return false;
  document.querySelector<QueueElement>('#queue')?.dispatch({
    type: 'ADD_ITEMS',
    payload: {
      nextQueueItemId: queue.nextQueueItemId,
      index,
      // What the user chose, which Music Together passes on
      insertPosition: position,
      items,
      shuffleEnabled: false,
      shouldAssignIds: true,
    },
  });
  return true;
};

/** Adds songs to the queue as the site's own menu does */
export const addToQueue = (videoIds: string | string[], position: string) =>
  insert([videoIds].flat(), position, (items) =>
    position === 'INSERT_AFTER_CURRENT_VIDEO'
      ? items.findIndex((item) => songOf(item)?.selected) + 1 || items.length
      : items.length,
  );

/**
 * Puts another song in the place of one in the queue, the one that plays or the
 * first of those after it. The one that plays starts anew.
 */
const replaceInQueue = async (from: string, to: string) => {
  const store = appStore();
  const place = (items: QueueItem[]) => {
    const playing = items.findIndex((item) => songOf(item)?.selected);
    return items.findIndex(
      (item, index) => index >= playing && songOf(item)?.videoId === from,
    );
  };
  const added = await insert([to], 'INSERT_AT_END', (items) => {
    const index = place(items);
    return index < 0 ? -1 : index + 1;
  });
  if (!store || !added) return false;
  const { items } = store.getState().queue;
  const index = place(items);
  if (songOf(items[index])?.selected) {
    store.dispatch({ type: 'SET_INDEX', payload: index + 1 });
  }
  store.dispatch({ type: 'REMOVE_ITEM', payload: index });
  return true;
};

/**
 * Swaps the song that plays and the next two for what `other` names, as the
 * queue moves on. Returns the stop.
 */
export const swapSongs = (
  other: (
    song: NonNullable<ReturnType<typeof songOf>>,
  ) => Promise<string | undefined>,
) => {
  let stopped = false;
  let busy = false;
  // The song for each one seen, or undefined for one that stays
  const found = new Map<string, string | undefined>();
  const check = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      for (;;) {
        const items = appStore()?.getState().queue.items ?? [];
        const playing = items.findIndex((item) => songOf(item)?.selected);
        const song = items
          .slice(Math.max(playing, 0), playing + 3)
          .map(songOf)
          .find(
            (it) =>
              it?.videoId &&
              (!found.has(it.videoId) || found.get(it.videoId) !== undefined),
          );
        if (!song || stopped) return;
        const { videoId } = song;
        if (!found.has(videoId)) {
          const id = await other(song).catch(() => undefined);
          found.set(videoId, id === videoId ? undefined : id);
        }
        const id = found.get(videoId);
        if (!id || stopped) continue;
        // One put in stays, or two could take turns
        found.set(id, undefined);
        originals.set(id, videoId);
        // Not again and again for a song that the site doesn't give
        if (!(await replaceInQueue(videoId, id))) found.set(videoId, undefined);
      }
    } catch (error) {
      console.warn('Could not swap a song:', error);
    } finally {
      busy = false;
    }
  };
  const unsubscribe = appStore()?.subscribe(check);
  check();
  return {
    /** Looks at every song anew */
    again: () => {
      found.clear();
      check();
    },
    /** Puts a song back that `id` stands in for, from the one that plays on */
    undo: async (id: string, original: string) => {
      found.clear();
      if (!originals.delete(id)) return;
      found.set(original, undefined);
      while (await replaceInQueue(id, original));
    },
    stop: () => {
      stopped = true;
      unsubscribe?.();
    },
  };
};
