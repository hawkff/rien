export interface GetPlayerResponse {
  playabilityStatus?: { status: string };
  playerConfig?: { audioConfig?: { loudnessDb?: number } };
  responseContext: ResponseContext;
  videoDetails: GetPlayerResponseVideoDetails;
  microformat: Microformat;
}

export interface ImageClass {
  thumbnails: ThumbnailElement[];
}

export interface ThumbnailElement {
  url: string;
}

export interface Microformat {
  microformatDataRenderer: MicroformatDataRenderer;
}

export interface MicroformatDataRenderer {
  urlCanonical: string;
  tags: string[];
  pageOwnerDetails: PageOwnerDetails;
  linkAlternates: LinkAlternate[];
  uploadDate: string;
}

export interface LinkAlternate {
  title?: string;
}

export interface PageOwnerDetails {
  name: string;
  externalChannelId: string;
}

export interface ResponseContext {
  serviceTrackingParams: ServiceTrackingParam[];
}

export interface ServiceTrackingParam {
  params: Param[];
}

export interface Param {
  key: string;
  value: string;
}

export interface GetPlayerResponseVideoDetails {
  videoId: string;
  title: string;
  lengthSeconds: string;
  thumbnail: ImageClass;
  viewCount: string;
  author: string;
  musicVideoType: string;
  elapsedSeconds: number;
  isPaused: boolean;

  // music only
  album?: string | null;
}
