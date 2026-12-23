export interface GetState {
  player: Player;
  queue: Queue;
}

export enum LikeType {
  Dislike = 'DISLIKE',
  Indifferent = 'INDIFFERENT',
  Like = 'LIKE',
}

export interface VolumeState {
  state: number;
  isMuted: boolean;
}

export interface DefaultIconClass {
  iconType: IconType;
}

export enum IconType {
  AddToPlaylist = 'ADD_TO_PLAYLIST',
  AddToRemoteQueue = 'ADD_TO_REMOTE_QUEUE',
  Album = 'ALBUM',
  Artist = 'ARTIST',
  Favorite = 'FAVORITE',
  Flag = 'FLAG',
  LibraryAdd = 'LIBRARY_ADD',
  LibrarySaved = 'LIBRARY_SAVED',
  Mix = 'MIX',
  MusicShuffle = 'MUSIC_SHUFFLE',
  Pause = 'PAUSE',
  PlayArrow = 'PLAY_ARROW',
  PlaylistAdd = 'PLAYLIST_ADD',
  QueuePlayNext = 'QUEUE_PLAY_NEXT',
  Remove = 'REMOVE',
  Share = 'SHARE',
  Unfavorite = 'UNFAVORITE',
  VolumeUp = 'VOLUME_UP',
}

export interface Subtitle {
  runs: ShortBylineTextRun[];
}

export interface ShortBylineTextRun {
  text: string;
}

export interface MenuItemRenderer {
  icon: DefaultIconClass;
}

export interface Player {
  volume: number;
}

// TODO: Add more
export type RepeatMode = 'NONE' | 'ONE' | 'ALL';

export interface Queue {
  automixItems: unknown[];
  autoplay: boolean;
  header?: { subtitle?: Subtitle } | null;
  items: QueueItem[];
  nextQueueItemId: number;
  playbackContentMode: string;
  queueContextParams: string;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
}

export interface QueueItem {
  playlistPanelVideoWrapperRenderer?: PlaylistPanelVideoWrapperRenderer;
  playlistPanelVideoRenderer?: ItemPlaylistPanelVideoRenderer;
}

export interface ItemPlaylistPanelVideoRenderer {
  title: Subtitle;
  thumbnail: unknown;
  lengthText: unknown;
  selected: boolean;
  videoId: string;
  navigationEndpoint?: {
    watchEndpoint?: {
      playlistId?: string;
      watchEndpointMusicSupportedConfigs?: {
        watchEndpointMusicConfig?: { musicVideoType?: string };
      };
    };
  };
  shortBylineText: Subtitle;
}

export interface PlaylistPanelVideoWrapperRenderer {
  primaryRenderer: PrimaryRenderer;
}

export interface PrimaryRenderer {
  playlistPanelVideoRenderer: ItemPlaylistPanelVideoRenderer;
}
