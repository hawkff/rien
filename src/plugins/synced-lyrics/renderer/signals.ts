import { createSignal } from 'solid-js';

import type { SyncedLyricsPluginConfig } from '../types';

// In a file of their own: modules that import each other read them on loading
export const [isVisible, setIsVisible] = createSignal(false);
export const [config, setConfig] =
  createSignal<SyncedLyricsPluginConfig | null>(null);
// In milliseconds, with the listener's timing
export const [currentTime, setCurrentTime] = createSignal(-1);
