import type { GetState, QueueItem } from '@/types/datahost-get-state';

export type Store = {
  dispatch: (obj: { type: string; payload?: unknown }) => void;

  getState: () => GetState;
  subscribe: (callback: () => void) => unknown;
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
