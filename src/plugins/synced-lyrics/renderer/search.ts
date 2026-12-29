import { RateLimitError } from '../providers/LRCLib';

import type { ProviderName, ProviderState } from '../providers';
import type { LyricResult } from '../types';

export type SearchCache = Partial<Record<ProviderName, ProviderState>>;

/** A miss is a result. Only errors can be tried again. */
export const searchProvider = async (
  cache: SearchCache,
  name: ProviderName,
  request: () => Promise<LyricResult | null>,
  publish: (state: ProviderState) => void,
) => {
  const previous = cache[name];
  if (previous && previous.state !== 'error') return;
  if (
    previous?.error instanceof RateLimitError &&
    Date.now() < previous.error.retryAt
  ) {
    return;
  }

  const pending: ProviderState = { state: 'fetching', data: null, error: null };
  cache[name] = pending;
  publish(pending);
  let result: ProviderState;
  try {
    result = { state: 'done', data: await request(), error: null };
  } catch (reason) {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    if (!(error instanceof RateLimitError)) console.error(error);
    result = { state: 'error', data: null, error };
  }
  if (cache[name] !== pending) return;
  cache[name] = result;
  publish(result);
};
