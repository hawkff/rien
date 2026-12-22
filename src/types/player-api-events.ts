import type { WatchNextResponse } from '@/types/music-player-desktop-internal';

export interface AlbumDetails {
  playerOverlays: PlayerOverlays;
}

export interface PlayerOverlays {
  playerOverlayRenderer: PlayerOverlayRenderer;
}

export interface PlayerOverlayRenderer {
  browserMediaSession: BrowserMediaSession;
}

export interface BrowserMediaSession {
  browserMediaSessionRenderer: BrowserMediaSessionRenderer;
}

export interface BrowserMediaSessionRenderer {
  album: Title;
}

export interface Title {
  runs: TitleRun[];
}

export interface TitleRun {
  text: string;
}

// see song-info-front.ts
export type VideoDataChangeValue = Record<string, unknown> & {
  videoId: string;
  title: string;
  author: string;

  playlistId: string;
  isUpcoming: boolean;
  loading: boolean;

  lengthSeconds: number;

  /**
   * Internal variable (for album data)
   **/
  ['\u0079\u0074\u006d\u0064WatchNextResponse']?: WatchNextResponse;
};

export interface PlayerAPIEvents {
  videodatachange: {
    value: VideoDataChangeValue;
    name: 'dataloaded' | 'dataupdated';
  };
  onStateChange: number;
}
