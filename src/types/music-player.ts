// TODO: fully type definitions for music-player

import type { GetPlayerResponse } from './get-player-response';
import type { PlayerAPIEvents } from './player-api-events';
import type { VideoDetails } from './video-details';
import type { WatchNextResponse } from '@/types/music-player-desktop-internal';

export interface MusicPlayer {
  getVideoData: () => VideoDetails;
  setPlaybackQualityRange: (quality: string) => void;
  getAvailableQualityLabels: () => string[];
  getPlayerResponse: () => GetPlayerResponse | null;
  getUserPlaybackQualityPreference: <Parameters extends unknown[], Return>(
    ...params: Parameters
  ) => Return;
  seekBy: (seconds: number) => void;
  loadVideoById: (
    videoId: string,
    startSeconds: number,
    suggestedQuality: string,
  ) => void;
  /**
   * Note: This doesn't resume playback, it plays from the start.
   */
  playVideo: () => void;
  pauseVideo: () => void;
  nextVideo: () => void;
  previousVideo: () => void;
  loadModule: (moduleName: string) => void;
  unloadModule: (moduleName: string) => void;
  setOption: <T>(optionName: string, key: string, value: T) => void;
  getOption: <T>(optionName: string, key: string) => T | null | undefined;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  /**
   * @param volume 0-100
   */
  setVolume: (volume: number) => void;
  getVolume: () => number;
  seekTo: (seconds: number) => void;
  /**
   * 1: playing
   * 2: paused
   */
  getPlayerState: () => number;
  getAvailablePlaybackRates: () => number[];
  getPlaybackQuality: () => string;
  setPlaybackQuality: (quality: string) => void;
  getAvailableQualityLevels: () => string[];
  /**
   * @return float between start and end in seconds
   */
  getCurrentTime: () => number;
  addEventListener: <K extends keyof PlayerAPIEvents>(
    type: K,
    listener: (
      this: Document,
      name: K extends 'videodatachange' ? PlayerAPIEvents[K]['name'] : never,
      data: K extends 'videodatachange' ? PlayerAPIEvents[K]['value'] : never,
    ) => void,
    options?: boolean | AddEventListenerOptions,
  ) => void;
  removeEventListener: <K extends keyof PlayerAPIEvents>(
    type: K,
    listener: (
      this: Document,
      name: K extends 'videodatachange' ? PlayerAPIEvents[K]['name'] : never,
      data: K extends 'videodatachange' ? PlayerAPIEvents[K]['value'] : never,
    ) => void,
    options?: boolean | EventListenerOptions,
  ) => void;
  // Only on videos that have them
  getAvailableAudioTracks?: () => { id: string }[];
  getAudioTrack?: () => { id: string } | undefined;
  setAudioTrack?: (track: { id: string }) => void;
  getPlaybackRate: () => number;
  setPlaybackRate: (playbackRate: number) => void;
  getWatchNextResponse(): WatchNextResponse;
}
