// The plugin menu groups the plugins into these sections, in this order. A
// plugin that is missing here goes into the last section, "other".
export const pluginSections = {
  playback: [
    'ab-loop',
    'crossfade',
    'disable-autoplay',
    'mpv-keys',
    'playback-speed',
    'playlist-clicks',
    'quality-changer',
    'radio-likes-filter',
    'skip-ai-artists',
    'skip-disliked-songs',
    'skip-silences',
    'song-start-times',
    'sponsorblock',
    'unobtrusive-player',
    'video-toggle',
  ],
  sound: [
    'audio-compressor',
    'custom-output-device',
    'equalizer',
    'exponential-volume',
    'loudness',
    'precise-volume',
  ],
  lyrics: ['captions-selector', 'synced-lyrics'],
  look: [
    'album-color-theme',
    'ambient-mode',
    'animated-covers',
    'blur-nav-bar',
    'clock',
    'hide-cover',
    'hide-page-parts',
    'transparent-player',
    'visualizer',
  ],
  library: ['album-actions', 'downloader', 'playlist-tags', 'song-links'],
  app: [
    'in-app-menu',
    'navigation',
    'notifications',
    'performance-improvement',
    'picture-in-picture',
    'shortcuts',
    'taskbar-mediacontrol',
    'touchbar',
  ],
  services: [
    'amuse',
    'api-server',
    'discord',
    'lumiastream',
    'music-together',
    'return-dislike',
    'scrobbler',
    'tuna-obs',
  ],
  privacy: ['auth-proxy-adapter', 'do-not-track'],
  other: [],
} satisfies Record<string, string[]>;

export type PluginSection = keyof typeof pluginSections;

export const sectionOf = (id: string) =>
  (Object.keys(pluginSections) as PluginSection[]).find((section) =>
    (pluginSections[section] as string[]).includes(id),
  ) ?? 'other';
