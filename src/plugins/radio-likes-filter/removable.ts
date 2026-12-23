import type { Queue, QueueItem } from '@/types/datahost-get-state';

// Songs checked ahead of the one that plays, and those left in any case
const ahead = 8;
const keep = 3;

const songOf = (item: QueueItem) =>
  item.playlistPanelVideoRenderer ??
  item.playlistPanelVideoWrapperRenderer?.primaryRenderer
    ?.playlistPanelVideoRenderer;

// A mix's list, not a playlist that the site's editors made
const isMix = (item: QueueItem) =>
  /^RD(?!CLAK)/.test(
    songOf(item)?.navigationEndpoint?.watchEndpoint?.playlistId ?? '',
  );

/**
 * The next step for the songs the site picked itself: ask for a song's likes,
 * or remove one with fewer than `minLikes`. Songs and lists the listener chose
 * stay.
 */
export const removable = (
  { items, automixItems }: Pick<Queue, 'items' | 'automixItems'>,
  likes: ReadonlyMap<string, number | undefined>,
  minLikes: number,
):
  | { ask: string; remove?: undefined }
  | { ask?: undefined; remove: { type: string; payload: number } }
  | undefined => {
  const playing = items.findIndex((item) => songOf(item)?.selected);
  const upcoming = [
    ...items
      .map((item, index) => ({ item, index, type: 'REMOVE_ITEM' }))
      .filter(({ item, index }) => index > playing && isMix(item)),
    ...(automixItems as QueueItem[]).map((item, index) => ({
      item,
      index,
      type: 'REMOVE_AUTOMIX_ITEM',
    })),
  ];
  for (const { item, index, type } of upcoming.slice(0, ahead)) {
    const id = songOf(item)?.videoId;
    if (!id) continue;
    if (!likes.has(id)) return { ask: id };
    if ((likes.get(id) ?? minLikes) < minLikes && upcoming.length > keep) {
      return { remove: { type, payload: index } };
    }
  }
  return undefined;
};
