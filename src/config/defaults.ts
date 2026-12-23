export interface WindowSizeConfig {
  width: number;
  height: number;
}

export interface WindowPositionConfig {
  x: number;
  y: number;
}

export interface DefaultConfig {
  'window-size': WindowSizeConfig;
  'window-maximized': boolean;
  'window-position': WindowPositionConfig;
  'url': string;
  'options': {
    language?: string;
    tray: boolean;
    appVisible: boolean;
    alwaysOnTop: boolean;
    hideMenu: boolean;
    hideMenuWarned: boolean;
    startAtLogin: boolean;
    disableHardwareAcceleration: boolean;
    removeUpgradeButton: boolean;
    newerPlayerBar: boolean;
    restartOnConfigChanges: boolean;
    trayClickPlayPause: boolean;
    autoResetAppCache: boolean;
    resumeOnStart: boolean;
    likeButtons: string;
    swapLikeButtonsOrder: boolean;
    /** Goes through Tor instead of the proxy and the exits */
    tor: boolean;
    /** Tor's program, when Rien can't find it itself */
    torPath: string;
    /** Connects without the proxy and the exits, and keeps both */
    proxyOff: boolean;
    proxy: string;
    /** Proxies Rien moves along when YouTube distrusts the one in use */
    proxyExits: string[];
    /** The exit in use */
    proxyExit: number;
    startingPage: string;
    overrideUserAgent: boolean;
    usePodcastParticipantAsArtist: boolean;
    themes: string[];
    customWindowTitle?: string;
    settingsPanel: {
      /** The window's side that it stands at */
      side: 'left' | 'right';
      width: number;
      /** Takes the window's width and height, down to the player */
      full: boolean;
      /** The size of its text, in percent */
      zoom: number;
      background: string;
      /** Switches, sliders and what is chosen */
      accent: string;
    };
  };
  'plugins': Record<string, unknown>;
}

export const defaultConfig: DefaultConfig = {
  'window-size': {
    width: 1100,
    height: 550,
  },
  'window-maximized': false,
  'window-position': {
    x: -1,
    y: -1,
  },
  'url': 'https://music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com',
  'options': {
    tray: false,
    appVisible: true,
    alwaysOnTop: false,
    hideMenu: false,
    hideMenuWarned: false,
    startAtLogin: false,
    disableHardwareAcceleration: false,
    removeUpgradeButton: false,
    newerPlayerBar: false,
    restartOnConfigChanges: false,
    trayClickPlayPause: false,
    autoResetAppCache: false,
    resumeOnStart: true,
    likeButtons: '',
    swapLikeButtonsOrder: false,
    tor: false,
    torPath: '',
    proxyOff: false,
    proxy: '',
    proxyExits: [],
    proxyExit: 0,
    startingPage: '',
    overrideUserAgent: false,
    usePodcastParticipantAsArtist: false,
    themes: [],
    settingsPanel: {
      side: 'right',
      width: 460,
      full: false,
      zoom: 100,
      background: '#000000',
      accent: '#30d158',
    },
  },
  'plugins': {},
};
