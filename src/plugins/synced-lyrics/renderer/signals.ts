import { createSignal } from 'solid-js';

import type { SyncedLyricsPluginConfig } from '../types';

// In a file of their own: modules that import each other read them on loading
export const [isVisible, setIsVisible] = createSignal(false);
export const [config, setConfig] =
  createSignal<SyncedLyricsPluginConfig | null>(null);
export const [outputKey, setOutputKey] = createSignal<string>();
export const outputOffset = () => {
  const key = outputKey();
  const ms = key && config()?.outputOffsetsMs?.[key];
  return typeof ms === 'number' && Math.abs(ms) <= 2000 ? ms : 0;
};
export const timing = () => (config()?.offsetMs ?? 0) + outputOffset();

// In milliseconds, with the listener's timing
export const [currentTime, setCurrentTime] = createSignal(-1);
