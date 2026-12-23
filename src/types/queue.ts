import type { GetState, QueueItem } from '@/types/datahost-get-state';

export type StoreAction = { type: string; payload?: unknown };

export type Store = {
  dispatch: (action: StoreAction) => void;

  getState: () => GetState;
  /** Returns the removal */
  subscribe: (callback: () => void) => () => void;
};

export type QueueElement = HTMLElement & {
  dispatch(obj: { type: string; payload?: unknown }): void;
  queue: QueueAPI;
};
export type QueueAPI = {
  getItems(): QueueItem[];
  shuffle(): void;
  store: {
    store: Store;
  };
  continuation?: string;
  autoPlaying?: boolean;
};

export type AddToToastAction = {
  addToToastAction: {
    item: {
      notificationTextRenderer: {
        successResponseText: { simpleText: string };
      };
    };
  };
};

export type AppElement = HTMLElement & {
  handleAddToToastAction?: (action: AddToToastAction) => void;
};
