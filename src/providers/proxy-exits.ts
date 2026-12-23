// Rien's proxy: one proxy, or a list of exits that Rien moves along when
// YouTube distrusts the one in use. Google asks signed-out players on such a
// network to "confirm you're not a bot" and refuses some of its requests; a
// cleaner exit gets through.
import path from 'node:path';

import ErrorHtmlAsset from '@assets/error.html?asset';
import { Mutex } from 'async-mutex';
import { deepmerge } from 'deepmerge-ts';
import {
  BrowserWindow,
  ipcMain,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  session,
} from 'electron';

import * as config from '@/config';
import { t } from '@/i18n';
import { defaultAuthProxyConfig } from '@/plugins/auth-proxy-adapter/config';
import { LoggerPrefix } from '@/utils';
import { exitLookup } from '@/utils/exit-dns';
import {
  activeExits,
  checkedList,
  exitAddress,
  exitRules,
  hasLogin,
  pacer,
  trafficPage,
  withoutLogin,
} from '@/utils/proxy-exits';
import { socksRelay } from '@/utils/socks-relay';

import { startTor, torExits, torReady } from './tor';

import type { AddressInfo, Server } from 'node:net';

export type ExitReason =
  | 'bot-check'
  | 'refused'
  | 'region'
  | 'silent'
  | 'stuck'
  | 'manual';
export type ExitChange = {
  exit: number;
  of: number;
  proxy: string;
  reason: ExitReason;
};

const viaTor = () => config.get('options.tor') ?? false;
const isOff = () => !viaTor() && config.get('options.proxyOff');
// The exits that are on; the ones switched off keep their place in the list
const listed = () => activeExits(config.get('options.proxyExits') ?? []);
const exits = () => (viaTor() ? torExits() : listed());
export const hasProxy = () =>
  !!config.get('options.proxy') || listed().length > 0;
// Tor's circuits are new on every start, so their place isn't kept
let torAt = 0;
const position = (count: number) => {
  const at = viaTor() ? torAt : (config.get('options.proxyExit') ?? 0);
  return count ? ((at % count) + count) % count : 0;
};
const inUse = (list = exits()) => list[position(list.length)];

// SOCKS5 exits and those with a login, each through a relay of its own on this
// computer, which logs in and has the exit connect over IPv4
const needsRelay = (exit: string) =>
  hasLogin(exit) || exit.startsWith('socks5:');
const relays = new Map<string, { server: Server; port: number }>();
const startRelay = (exit: string) =>
  new Promise<{ server: Server; port: number }>((resolve, reject) => {
    const server = socksRelay(
      () => exit,
      // Tor looks names up itself, over IPv4 only
      viaTor() ? undefined : exitLookup(exit),
    );
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, port: (server.address() as AddressInfo).port }),
    );
  });
/** The exits as Chromium's proxy rules name them */
const ruleExits = async (list: string[]) => {
  const active = new Set(list);
  for (const [exit, relay] of relays) {
    if (!active.has(exit)) {
      relay.server.close();
      relays.delete(exit);
    }
  }
  for (const exit of active) {
    if (needsRelay(exit) && !relays.has(exit)) {
      relays.set(exit, await startRelay(exit));
    }
  }
  return list.map((exit) => {
    const relay = relays.get(exit);
    return relay ? `socks5://127.0.0.1:${relay.port}` : exit;
  });
};

/** The proxy rules Rien starts with: its exits from the one in use, or its one proxy */
export const startupProxy = async () => {
  if (viaTor()) {
    await startTor().catch((error: unknown) =>
      console.error(LoggerPrefix, 'Could not start Tor:', error),
    );
    // Never a direct connection: without Tor nothing listens here
    if (!torExits().length) return 'socks5://127.0.0.1:9';
  } else if (isOff()) return '';
  const list = exits();
  if (list.length)
    return exitRules(await ruleExits(list), position(list.length));
  const proxy = config.get('options.proxy');
  if (!proxy) return '';
  if (await config.plugins.isEnabled('auth-proxy-adapter')) {
    // The adapter's local proxy, which logs in to the proxy set
    const { hostname, port } = deepmerge(
      defaultAuthProxyConfig,
      config.get('plugins.auth-proxy-adapter') ?? {},
    ) as typeof defaultAuthProxyConfig;
    return `socks5://${hostname}:${port}`;
  }
  // Chromium's own notation, such as several proxies at once, stays as it is
  const address = exitAddress(proxy);
  return address ? (await ruleExits([address]))[0] : proxy;
};

/** Opens the window's page again, also when it never opened */
export const reopen = ({ webContents }: BrowserWindow) => {
  const url = webContents.getURL();
  return webContents
    .loadURL(url.startsWith('https:') ? url : config.get('url'))
    .catch(() => {}); // The window shows the error page
};

// Changes of the route one after another, each by the settings of its turn: a
// slow start of Tor must not end after Tor was turned off
const routing = new Mutex();

/** Puts the proxy settings to use without a restart */
export const applyProxy = () =>
  routing.runExclusive(async () => {
    const proxyRules = await startupProxy();
    await session.defaultSession.setProxy(
      proxyRules ? { mode: 'fixed_servers', proxyRules } : { mode: 'system' },
    );
  });

const useExit = async (list: string[], at: number, reason?: ExitReason) => {
  if (viaTor()) torAt = at;
  else config.set('options.proxyExit', at);
  // New requests go through it; the sockets of the exit before stay in a
  // pool of their own
  await session.defaultSession.setProxy({
    mode: 'fixed_servers',
    proxyRules: exitRules(await ruleExits(list), at),
  });
  if (!reason) return;
  const change: ExitChange = {
    exit: at + 1,
    of: list.length,
    proxy: withoutLogin(list[at]),
    reason,
  };
  // For the API server's live feed, as the page's events reach it
  ipcMain.emit('peard:exit-changed', {}, change);
};

// Each exit at most once every 10 minutes when Rien moves by itself, counted
// for each reason: dead exits must not use up the tries for blocked ones
const pacers = new Map<ExitReason, ReturnType<typeof pacer>>();
const allow = (reason: ExitReason, limit: number) => {
  const paced = pacers.get(reason) ?? pacer(10 * 60 * 1000);
  pacers.set(reason, paced);
  return paced(limit);
};

/** Moves to the next exit; false when there is none to move to */
export const nextExit = (reason: ExitReason) =>
  routing.runExclusive(() => moveOn(reason));
const moveOn = async (reason: ExitReason) => {
  if (isOff()) return false;
  const list = exits();
  const count = list.length;
  // The regional block is a whole page. Don't reload the first blocked exit.
  const limit = reason === 'region' ? count - 1 : count;
  if (count < 2 || (reason !== 'manual' && !allow(reason, limit))) return false;
  await useExit(list, (position(count) + 1) % count, reason);
  return true;
};

// Ends the wait for the page that loads: it is there, or Rien gave up on it
let pageSettled = () => {};

/**
 * An exit that hangs gives no error: the window would stay black until Chromium
 * gives up, minutes later. A page without an answer, or whose player never
 * comes, moves on to the next exit, and to the error page when there is none.
 */
export const leaveSilentExits = (win: BrowserWindow) => {
  let timer: NodeJS.Timeout | undefined;
  let waits = 0;
  const { webContents } = win;
  const stop = () => {
    waits++;
    clearTimeout(timer);
  };
  // Leaves the exit unless `stop` comes first
  const leaveAfter = (ms: number, url: string) => {
    stop();
    if (isOff() || !(viaTor() || hasProxy())) return;
    const wait = waits;
    const torDeadline = Date.now() + 90_000;
    const leave = async () => {
      // Tor holds requests until it is connected
      if (viaTor() && !torReady()) {
        if (Date.now() < torDeadline) timer = setTimeout(leave, 5000);
        else webContents.loadFile(ErrorHtmlAsset);
        return;
      }
      const moved = await nextExit('silent');
      // The page came, or the window closed, during the move
      if (wait !== waits) return;
      if (moved) {
        webContents.loadURL(url).catch(() => {});
      } else {
        timer = setTimeout(() => webContents.loadFile(ErrorHtmlAsset), 20_000);
      }
    };
    timer = setTimeout(leave, ms);
  };
  webContents.on(
    'did-start-navigation',
    ({ url, isMainFrame, isSameDocument }) => {
      if (!isMainFrame || isSameDocument) return;
      // Calls between pages, as Music Together makes, would go around Tor
      webContents.setWebRTCIPHandlingPolicy(
        viaTor() ? 'disable_non_proxied_udp' : 'default',
      );
      if (url.startsWith('https:')) {
        leaveAfter(viaTor() ? 12_000 : 7000, url);
      } else stop();
    },
  );
  webContents.on('did-navigate', async (_, url) => {
    if (url.startsWith(config.defaultConfig.url)) {
      leaveAfter(viaTor() ? 30_000 : 20_000, url);
      return;
    }
    stop();
    const page = trafficPage(url, config.defaultConfig.url);
    const wait = waits;
    if (page && (await nextExit('refused')) && wait === waits) {
      webContents.loadURL(page).catch(() => {});
    }
  });
  pageSettled = stop;
  ipcMain.on('peard:player-there', stop);
  win.on('closed', () => {
    stop();
    ipcMain.removeListener('peard:player-there', stop);
  });
};

/**
 * Keeps a new list, and the exit in use if it is still on, or else `use`, or
 * else the first. Says whether the exit in use changed: the song's stream is
 * tied to the exit's address.
 */
const saveExits = async (list: string[], use?: string) => {
  const previous = inUse();
  config.set('options.proxyExits', list);
  // The list waits until Tor is off
  if (viaTor()) return { changed: false, inUse: null };
  const before = isOff() ? undefined : previous;
  const active = activeExits(list);
  if (active.length === 0) {
    config.set('options.proxyExit', 0);
    await ruleExits([]);
    await applyProxy();
    return { changed: before !== undefined, inUse: null };
  }
  config.set('options.proxyOff', false);
  const target =
    use && active.includes(use)
      ? use
      : before && active.includes(before)
        ? before
        : active[0];
  await routing.runExclusive(() =>
    useExit(
      active,
      active.indexOf(target),
      target === before ? undefined : 'manual',
    ),
  );
  return { changed: target !== before, inUse: target };
};

let editor: BrowserWindow | undefined;
// Only the editor may read or change the exits: the music page's bridge
// reaches the same handlers
const fromEditor = (event: IpcMainEvent | IpcMainInvokeEvent) =>
  editor !== undefined &&
  !editor.isDestroyed() &&
  event.sender === editor.webContents;

/** Opens the exits editor, or brings it to the front */
export const openExitsEditor = (
  parent: BrowserWindow,
  onClosed: () => void,
) => {
  if (editor && !editor.isDestroyed()) return editor.focus();
  // Built next to the main process's code by build:exits
  const folder = path.join(import.meta.dirname, '..', 'exits');
  editor = new BrowserWindow({
    parent,
    title: t('main.dialog.proxy-exits.editor.title'),
    width: 780,
    height: 620,
    minWidth: 560,
    minHeight: 420,
    backgroundColor: '#0f0f0f',
    show: false,
    webPreferences: {
      preload: path.join(folder, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  // Not the app's menu, whose items act on the music window
  editor.removeMenu();
  editor.webContents.on('will-navigate', (event) => event.preventDefault());
  editor.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  editor.once('ready-to-show', () => editor?.show());
  editor.on('closed', () => {
    editor = undefined;
    onClosed();
  });
  editor.loadFile(path.join(folder, 'index.html'));
};

export const setupProxyExits = () => {
  // The page asks when YouTube distrusts the exit, never to move by hand
  ipcMain.handle('peard:next-exit', (event, reason: unknown) => {
    if (
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.origin !== config.defaultConfig.url ||
      !['region', 'refused', 'bot-check', 'stuck'].includes(String(reason))
    ) {
      return false;
    }
    // The page is the site's regional block, not one without its player
    if (reason === 'region') pageSettled();
    return nextExit(reason as ExitReason);
  });
  ipcMain.handle('peard:exits-load', (event) => {
    if (!fromEditor(event)) throw new Error('Not the exits editor');
    return {
      list: config.get('options.proxyExits') ?? [],
      inUse: viaTor() ? null : (inUse() ?? null),
      // Raw, for the editor to fill in
      text: t('main.dialog.proxy-exits.editor', {
        returnObjects: true,
        skipInterpolation: true,
      }),
    };
  });
  ipcMain.handle(
    'peard:exits-save',
    async (event, list: unknown, use: unknown) => {
      if (!fromEditor(event)) throw new Error('Not the exits editor');
      // The editor checked the list; Rien checks it again before it routes
      // traffic through it
      const checked = checkedList(list);
      if (!checked) throw new Error('Not a list of proxy addresses');
      // The editor may close while Rien saves
      const music = editor?.getParentWindow();
      const saved = await saveExits(
        checked,
        typeof use === 'string' ? use : undefined,
      );
      if (saved.changed && music && !music.isDestroyed()) {
        reopen(music);
      }
      return { list: checked, inUse: saved.inUse };
    },
  );
  ipcMain.on('peard:exits-close', (event) => {
    if (fromEditor(event)) editor?.close();
  });
};
