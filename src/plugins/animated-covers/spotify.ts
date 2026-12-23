import { BrowserWindow, net, session } from 'electron';

import { findSong } from '@/plugins/song-links/find';

import { canvasIn, canvasRequest } from './canvas';

import type { Song } from '@/utils/song-match';

const site = 'https://open.spotify.com/';
const signedInCookie = { url: site, name: 'sp_dc' };

export const isSignedIn = async () =>
  (await session.defaultSession.cookies.get(signedInCookie)).length > 0;

export const signOut = () => {
  token = undefined;
  return session.defaultSession.cookies.remove(site, signedInCookie.name);
};

/** Opens Spotify's own sign-in; true once the listener is in */
export const signIn = async (parent: BrowserWindow) => {
  token = undefined;
  const window = new BrowserWindow({
    parent,
    width: 520,
    height: 760,
    autoHideMenuBar: true,
  });
  const done = new Promise<boolean>((resolve) => {
    const check = async () => {
      if (!(await isSignedIn())) return;
      resolve(true);
      if (!window.isDestroyed()) window.close();
    };
    window.webContents.on('did-navigate', check);
    window.on('closed', () => resolve(isSignedIn()));
  });
  window
    .loadURL(
      `https://accounts.spotify.com/login?continue=${encodeURIComponent(site)}`,
    )
    .catch(() => {});
  return done;
};

type Token = { authorization: string; client?: string; until: number };
let token: Promise<Token | undefined> | undefined;

// Spotify's page gets a token for its own requests. It loads out of sight, and
// closes with the first request that has one. The token lasts an hour.
const readToken = async () => {
  const window = new BrowserWindow({ show: false });
  const { webContents } = window;
  webContents.setAudioMuted(true);
  try {
    // The debugger answers only once there is a page
    await window.loadURL('about:blank');
    webContents.debugger.attach();
    await webContents.debugger.sendCommand('Network.enable');
    return await new Promise<Token | undefined>((resolve) => {
      webContents.debugger.on('message', (_, method, params) => {
        if (method !== 'Network.requestWillBeSent') return;
        const { request } = params as {
          request: { url: string; headers: Record<string, string> };
        };
        const header = (name: string) =>
          Object.entries(request.headers).find(
            ([key]) => key.toLowerCase() === name,
          )?.[1];
        const authorization = header('authorization');
        if (
          !authorization?.startsWith('Bearer ') ||
          !new URL(request.url).hostname.endsWith('.spotify.com')
        )
          return;
        resolve({
          authorization,
          client: header('client-token'),
          until: Date.now() + 50 * 60 * 1000,
        });
      });
      window.loadURL(site).catch(() => {});
      setTimeout(resolve, 30_000, undefined);
    });
  } finally {
    window.destroy();
  }
};

const getToken = async () => {
  const known = await token;
  if (!known || known.until < Date.now()) {
    token = readToken().catch((): undefined => undefined);
  }
  return token;
};

/** The short video that Spotify shows with a song, if it has one */
export const findCanvas = async (song: Song) => {
  if (!(await isSignedIn())) return undefined;
  const { url, exact } = await findSong('spotify', song);
  const id = /track\/(\w{22})/.exec(url)?.[1];
  if (!exact || !id) return undefined;
  const access = await getToken();
  if (!access) throw new Error('Spotify gave no token');
  const response = await net.fetch(
    'https://spclient.wg.spotify.com/canvaz-cache/v0/canvases',
    {
      method: 'POST',
      headers: {
        'authorization': access.authorization,
        'client-token': access.client ?? '',
        'content-type': 'application/x-protobuf',
        'accept': 'application/protobuf',
      },
      body: canvasRequest(id),
      credentials: 'omit',
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (response.status === 401) token = undefined;
  if (!response.ok) throw new Error(`Spotify answered ${response.status}`);
  return canvasIn(new Uint8Array(await response.arrayBuffer()));
};
