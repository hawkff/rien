import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { BotGuardClient, getChallenge } from 'bgutils-js/botguard';
import { buildURL, getHeaders } from 'bgutils-js/utils';
import { WebPoMinter } from 'bgutils-js/webpo';
import { app, type BrowserWindow, dialog, ipcMain, shell } from 'electron';
import is from 'electron-is';
import filenamify from 'filenamify';
import NodeID3 from 'node-id3';
import {
  Innertube,
  UniversalCache,
  Utils,
  YTNodes,
  Platform,
  type YT,
  type YTMusic,
  type Types,
} from '\u0079\u006f\u0075\u0074\u0075\u0062\u0065i.js';

import { t } from '@/i18n';
import { loadNative } from '@/native';
import { getNetFetchAsFetch } from '@/plugins/utils/main';
import {
  registerCallback,
  cleanupName,
  getImage,
  MediaType,
  type SongInfo,
  SongInfoEvent,
} from '@/providers/song-info';

import { historyStore, writeNew } from './history';
import { fileKey, isDue, toRemove, withPlay } from './often';
import {
  cropMaxWidth,
  getFolder,
  sendFeedback as sendFeedback_,
  setBadge,
} from './utils';

import { containerOf, DefaultPresetList, presetName } from '../types';

import type { DownloaderPluginConfig } from '../index';
import type { BackendContext } from '@/types/contexts';
import type { GetPlayerResponse } from '@/types/get-player-response';
import type { WebPoSignalOutput } from 'bgutils-js/shared-types';

type CustomSongInfo = SongInfo & { trackId?: string };

// bgutils-js 4 no longer generates a PO token in one call. These are the steps
// its old `BG.PoToken.generate` ran.
const generatePoToken = async ({
  program,
  globalName,
  requestKey,
  identifier,
  fetch,
}: {
  program: string;
  globalName: string;
  requestKey: string;
  identifier: string;
  fetch: typeof globalThis.fetch;
}) => {
  const botGuard = await BotGuardClient.create({
    program,
    globalName,
    globalObject: globalThis,
  });
  const webPoSignalOutput: WebPoSignalOutput = [];
  const botGuardResponse = await botGuard.snapshot({ webPoSignalOutput });

  const response = await fetch(buildURL('GenerateIT'), {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify([requestKey, botGuardResponse]),
  });
  if (!response.ok) {
    throw new Error(`GenerateIT failed with status ${response.status}`);
  }
  const integrityTokenResponse: unknown = await response.json();
  if (
    !Array.isArray(integrityTokenResponse) ||
    typeof integrityTokenResponse[0] !== 'string'
  ) {
    throw new Error('GenerateIT returned an unexpected response');
  }
  const [
    integrityToken,
    estimatedTtlSecs,
    mintRefreshThreshold,
    websafeFallbackToken,
  ] = integrityTokenResponse as [string, number, number, string];

  const minter = await WebPoMinter.create(
    {
      integrityToken,
      estimatedTtlSecs,
      mintRefreshThreshold,
      websafeFallbackToken,
    },
    webPoSignalOutput,
  );
  return minter.mintAsWebsafeString(identifier);
};

Platform.shim.eval = (
  data: Types.BuildScriptResult,
  env: Record<string, Types.VMPrimative>,
) => {
  const properties = [];

  if (env.n) {
    properties.push(`n: exportedVars.nFunction("${env.n}")`);
  }

  if (env.sig) {
    properties.push(`sig: exportedVars.sigFunction("${env.sig}")`);
  }

  const code = `${data.output}\nreturn { ${properties.join(', ')} }`;

  // oxlint-disable-next-line typescript/no-unsafe-return,typescript/no-implied-eval,typescript/no-unsafe-call
  return new Function(code)();
};

let yt: Innertube;
// Settles once `yt` is set up. Downloads wait for it.
let innertubeReady = Promise.resolve();
// Innertube keeps the cookies it was made with, so a sign-in or sign-out in
// the window makes it start again for the next download
let signInChanged = false;
// A setup that failed, for example while offline at launch, runs again for the
// next download.
const ensureInnertube = () => {
  if (signInChanged) {
    signInChanged = false;
    innertubeReady = innertubeReady.then(setUpInnertube, setUpInnertube);
  } else innertubeReady = innertubeReady.catch(() => setUpInnertube());
  return innertubeReady;
};
let win: BrowserWindow;
let playingUrl: string | undefined;

const isPremium = async () => {
  // The flag that the site's own player reads; false when signed out
  return (await win.webContents.executeJavaScript(
    '!!yt.config_.IS_SUBSCRIBER',
  )) as boolean;
};

const sendError = (error: Error, source?: string) => {
  win.setProgressBar(-1); // Close progress bar
  setBadge(0); // Close badge
  sendFeedback_(win); // Reset feedback

  const songNameMessage = source ? `\nin ${source}` : '';
  const cause = error.cause
    ? `\n\n${
        // oxlint-disable-next-line typescript/no-base-to-string,typescript/restrict-template-expressions
        error.cause instanceof Error ? error.cause.toString() : error.cause
      }`
    : '';
  const message = `${error.toString()}${songNameMessage}${cause}`;

  console.error(message);
  console.trace(error);
  dialog.showMessageBox(win, {
    type: 'info',
    buttons: [t('plugins.downloader.backend.dialog.error.buttons.ok')],
    title: t('plugins.downloader.backend.dialog.error.title'),
    message: t('plugins.downloader.backend.dialog.error.message'),
    detail: message,
  });
};

export const getCookieFromWindow = async (win: BrowserWindow) => {
  return (
    await win.webContents.session.cookies.get({
      url: 'https://music.\u0079\u006f\u0075\u0074\u0075\u0062\u0065.com',
    })
  )
    .map((it) => it.name + '=' + it.value)
    .join(';');
};

let config: DownloaderPluginConfig;

export const onMainLoad = async ({
  window: _win,
  getConfig,
  ipc,
}: BackendContext<DownloaderPluginConfig>) => {
  win = _win;
  config = await getConfig();

  ipc.handle('download-song', (url: string) => downloadSong(url));
  ipc.on('peard:video-src-changed', (data: GetPlayerResponse) => {
    playingUrl = data.microformat?.microformatDataRenderer?.urlCanonical;
  });
  ipc.handle('download-playlist-request', async (url: string) =>
    downloadPlaylist(url),
  );

  downloadSongOnFinishSetup({ ipc, getConfig });
  downloadOftenPlayed();
  win.webContents.session.cookies.on('changed', (_, { name }) => {
    if (name === 'SAPISID' || name === '__Secure-3PAPISID')
      signInChanged = true;
  });

  // The page starts loading only after every plugin has started, and this
  // setup makes several network requests, so it runs in the background.
  innertubeReady = setUpInnertube();
  innertubeReady.catch((error: unknown) => {
    console.error('Could not set up the downloader:', error);
  });
};

const setUpInnertube = async () => {
  const netFetch = getNetFetchAsFetch();
  // Downloads wait for this setup, so a stalled request must not hold them
  // up. Requests after the setup, such as the downloads, have no time limit.
  let settingUp = true;
  const fetch: typeof globalThis.fetch = (input, init) =>
    netFetch(
      input,
      settingUp ? { ...init, signal: AbortSignal.timeout(15_000) } : init,
    );

  yt = await Innertube.create({
    cache: new UniversalCache(false),
    cookie: await getCookieFromWindow(win),
    generate_session_locally: true,
    fetch,
  });

  const requestKey = 'O43z0dpjhgX20SCx4KAo';
  const visitorData = yt.session.context.client.visitorData;

  if (visitorData) {
    let dom: { close(): Promise<void> } | undefined;
    try {
      const [width, height] = win.getSize();
      // emulate jsdom using linkedom
      const window = new (await import('happy-dom')).Window({
        width,
        height,
        console,
        // BotGuard creates an iframe. happy-dom 21 blocks iframes by default.
        settings: { enableIframePageLoading: true },
      });
      dom = window.happyDOM;
      const document = window.document;

      Object.assign(globalThis, {
        window,
        document,
      });

      const bgChallenge = await getChallenge({
        requestKey,
        fetchFunction: fetch,
      });
      const interpreterJavascript =
        bgChallenge.interpreterJavascript
          ?.privateDoNotAccessOrElseSafeScriptWrappedValue;

      if (
        interpreterJavascript &&
        bgChallenge.program &&
        bgChallenge.globalName
      ) {
        // This is a workaround to run the interpreterJavascript code
        // Maybe there is a better way to do this (e.g. https://github.com/Siubaak/sval ?)
        // oxlint-disable-next-line typescript/no-implied-eval,typescript/no-unsafe-call
        new Function(interpreterJavascript)();

        yt.session.po_token = await generatePoToken({
          program: bgChallenge.program,
          globalName: bgChallenge.globalName,
          requestKey,
          identifier: visitorData,
          fetch,
        });
      }
    } catch (error: unknown) {
      console.warn('Could not generate a PO token:', error);
    } finally {
      const context: Partial<typeof globalThis> = globalThis;
      delete context.window;
      delete context.document;
      // Ends the timers and frames that BotGuard leaves in it
      dom?.close().catch(console.warn);
    }
  }

  settingUp = false;
};

export const onConfigChange = (newConfig: DownloaderPluginConfig) => {
  config = newConfig;
};

export async function downloadSong(
  url: string,
  playlistFolder?: string,
  trackId?: string,
  increasePlaylistProgress: (value: number) => void = () => {},
) {
  let resolvedName;
  try {
    await downloadSongUnsafe(
      'url',
      url,
      (name: string) => (resolvedName = name),
      playlistFolder,
      trackId,
      increasePlaylistProgress,
    );
  } catch (error: unknown) {
    sendError(error as Error, resolvedName || url);
  }
}

export async function downloadSongFromId(
  id: string,
  playlistFolder?: string,
  trackId?: string,
  increasePlaylistProgress: (value: number) => void = () => {},
) {
  let resolvedName;
  try {
    await downloadSongUnsafe(
      'id',
      id,
      (name: string) => (resolvedName = name),
      playlistFolder,
      trackId,
      increasePlaylistProgress,
    );
  } catch (error: unknown) {
    sendError(error as Error, resolvedName || id);
  }
}

function downloadSongOnFinishSetup({
  ipc,
}: Pick<BackendContext<DownloaderPluginConfig>, 'ipc' | 'getConfig'>) {
  let currentUrl: string | undefined;
  let duration: number | undefined;
  let time = 0;

  const defaultDownloadFolder = app.getPath('downloads');

  registerCallback((songInfo: SongInfo, event) => {
    if (event === SongInfoEvent.TimeChanged) {
      const elapsedSeconds = songInfo.elapsedSeconds ?? 0;
      if (elapsedSeconds > time) time = elapsedSeconds;
      return;
    }
    if (
      !songInfo.isPaused &&
      songInfo.url !== currentUrl &&
      config.downloadOnFinish?.enabled
    ) {
      if (typeof currentUrl === 'string' && duration && duration > 0) {
        if (
          config.downloadOnFinish.mode === 'seconds' &&
          duration - time <= config.downloadOnFinish.seconds
        ) {
          downloadSong(
            currentUrl,
            config.downloadOnFinish.folder ??
              config.downloadFolder ??
              defaultDownloadFolder,
          );
        } else if (
          config.downloadOnFinish.mode === 'percent' &&
          time >= duration * (config.downloadOnFinish.percent / 100)
        ) {
          downloadSong(
            currentUrl,
            config.downloadOnFinish.folder ??
              config.downloadFolder ??
              defaultDownloadFolder,
          );
        }
      }

      currentUrl = songInfo.url;
      duration = songInfo.songDuration;
      time = 0;
    }
  });

  ipcMain.on('peard:player-api-loaded', () => {
    ipc.send('peard:setup-time-changed-listener');
  });
}

let store: ReturnType<typeof historyStore> | undefined;
let refreshDownloads: (() => void | Promise<void>) | undefined;
export const oftenHistory = (refresh?: () => void | Promise<void>) => {
  if (refresh) refreshDownloads = refresh;
  store ??= historyStore(join(app.getPath('userData'), 'often-played.json'));
  return store;
};

// Songs that the listener plays often, kept in a folder of their own. What was
// played stays in Rien's own files.
const downloadOftenPlayed = () => {
  const history = oftenHistory();
  const folder = () =>
    join(
      getFolder(config.downloadFolder),
      t('plugins.downloader.often.folder'),
    );

  const heard = async (id: string, title: string) => {
    const often = config.often;
    if (!often?.enabled) return;
    const played = await history.update((songs) =>
      withPlay(songs, id, title, Date.now()),
    );
    // Leave the history unlocked during a download, then use the latest pins.
    const directory = folder();
    let result: Awaited<ReturnType<typeof downloadSongUnsafe>>;
    if (isDue(played, id, often, directory, config.selectedPreset)) {
      try {
        result = await downloadSongUnsafe('often', id, () => {}, directory);
      } catch {
        console.warn('Could not download a song played often');
      }
    }
    let changed = false;
    await history.update(async (songs) => {
      const next = { ...songs };
      if (result) {
        next[id] = { ...songs[id], occupied: undefined, ...result };
        changed = true;
      }
      const settings = config.often;
      const remove = settings?.enabled
        ? toRemove(next, settings, Date.now())
        : [];
      for (const old of remove) {
        const { file, ...song } = next[old];
        if (!file) continue;
        const key = fileKey(file);
        const shared = Object.entries(next).some(
          ([other, it]) => other !== old && it.file && fileKey(it.file) === key,
        );
        // To the trash, and only what this put into its folder
        if (!shared && dirname(file) === folder() && existsSync(file)) {
          try {
            if ((await lstat(file)).isFile()) await shell.trashItem(file);
          } catch {
            // It stays listed, for the next time
            console.warn('Could not remove a song played often');
            continue;
          }
        }
        next[old] = song;
        changed = true;
      }
      return changed ? next : songs;
    }, 'files-changed');
    if (changed && !win.isDestroyed()) await refreshDownloads?.();
  };

  let current: string | undefined;
  let counted = false;
  // One after another: each reads what the one before wrote
  let queue = Promise.resolve();
  registerCallback(({ videoId, title, songDuration, elapsedSeconds }) => {
    // Another song, or the same one from its start: repeat plays it anew
    if (videoId !== current || (elapsedSeconds ?? 0) < 2) {
      current = videoId;
      counted = false;
    }
    // Heard for half a minute, or to its middle if it is shorter
    if (counted || (elapsedSeconds ?? 0) < Math.min(30, songDuration / 2))
      return;
    if (!songDuration || typeof title !== 'string') return;
    if (typeof videoId !== 'string' || !/^[\w-]+$/.test(videoId)) return;
    counted = true;
    queue = queue
      .then(() => heard(videoId, title))
      .catch(() => console.warn('Could not update songs played often'));
  });
};

async function downloadSongUnsafe(
  source: 'url' | 'id' | 'often',
  idOrUrl: string,
  setName: (name: string) => void,
  playlistFolder?: string,
  trackId?: string,
  increasePlaylistProgress: (value: number) => void = () => {},
) {
  const sendFeedback = (message: unknown, progress?: number) => {
    if (!playlistFolder) {
      sendFeedback_(win, message);
      if (progress && !isNaN(progress)) {
        win.setProgressBar(progress);
      }
    }
  };

  sendFeedback(t('plugins.downloader.backend.feedback.downloading'), 2);

  let id: string | null;
  if (source !== 'url') {
    id = idOrUrl;
  } else {
    id = getVideoId(idOrUrl);
    if (typeof id !== 'string')
      throw new Error(
        t('plugins.downloader.backend.feedback.video-id-not-found'),
      );
  }

  await ensureInnertube();
  let info: YTMusic.TrackInfo | YT.VideoInfo = await yt.music.getInfo(id);

  if (!info) {
    throw new Error(
      t('plugins.downloader.backend.feedback.video-id-not-found'),
    );
  }

  const metadata = getMetadata(info);
  if (metadata.album === 'N/A') {
    metadata.album = '';
  }

  metadata.trackId = trackId;

  const dir =
    playlistFolder || config.downloadFolder || app.getPath('downloads');
  const name = `${metadata.artist ? `${metadata.artist} - ` : ''}${
    metadata.title
  }`;
  setName(name);

  let playabilityStatus = info.playability_status;
  let bypassedResult: YT.VideoInfo;
  if (playabilityStatus?.status === 'LOGIN_REQUIRED') {
    // Try to bypass the age restriction
    bypassedResult = await getAndroidTvInfo(id);
    playabilityStatus = bypassedResult.playability_status;

    if (playabilityStatus?.status === 'LOGIN_REQUIRED') {
      throw new Error(
        `[${playabilityStatus.status}] ${playabilityStatus.reason}`,
      );
    }

    info = bypassedResult;
  }

  if (playabilityStatus?.status === 'UNPLAYABLE') {
    const errorScreen =
      playabilityStatus.error_screen as YTNodes.PlayerErrorMessage | null;
    throw new Error(
      `[${playabilityStatus.status}] ${errorScreen?.reason.text}: ${errorScreen?.subreason.text}`,
    );
  }

  const preset = config.selectedPreset;
  const presetSetting = DefaultPresetList[presetName(preset)];

  const downloadOptions: Types.FormatOptions = {
    type: (await isPremium()) ? 'audio' : 'video+audio', // Audio, video or video+audio
    quality: 'best', // Best, bestefficiency, 144p, 240p, 480p, 720p and so on.
    // The MP3 conversion decodes AAC, which YouTube serves in MP4.
    format: presetSetting.extension === 'mp3' ? 'mp4' : 'any', // Media container format
  };

  const format = info.chooseFormat(downloadOptions);

  const targetFileExtension = presetSetting.extension ?? containerOf(format);

  let filename = filenamify(`${name}.${targetFileExtension}`, {
    replacement: '_',
    maxLength: 255,
  });
  if (!is.macOS()) {
    filename = filename.normalize('NFC');
  }
  const filePath = join(dir, filename);

  if ((source === 'often' || config.skipExisting) && existsSync(filePath)) {
    // Never overwrite a pin or adopt someone else's file for cleanup.
    if (source === 'often') return { occupied: { path: filePath, preset } };
    sendFeedback(null, -1);
    return undefined;
  }

  const stream = await info.download(downloadOptions);

  console.info(
    t('plugins.downloader.backend.feedback.download-info', {
      artist: metadata.artist,
      title: metadata.title,
      videoId: metadata.videoId,
    }),
  );

  const iterableStream = Utils.streamToIterable(stream);

  mkdirSync(dir, { recursive: true });

  let fileBuffer: Uint8Array | null = await iterableStreamToProcessedUint8Array(
    iterableStream,
    targetFileExtension,
    metadata,
    format.content_length ?? 0,
    sendFeedback,
    increasePlaylistProgress,
  );

  if (fileBuffer && targetFileExtension === 'mp3') {
    fileBuffer = await writeID3(
      Buffer.from(fileBuffer),
      metadata,
      sendFeedback,
    );
  }

  if (fileBuffer) {
    if (source === 'often') {
      const bytes = fileBuffer;
      await writeNew(filePath, (file) => file.writeFile(bytes));
    } else writeFileSync(filePath, fileBuffer);
  }

  sendFeedback(null, -1);
  if (source !== 'often') {
    console.info(
      t('plugins.downloader.backend.feedback.done', {
        filePath,
      }),
    );
  }
  return fileBuffer ? { file: filePath } : undefined;
}

async function downloadChunks(
  stream: AsyncGenerator<Uint8Array, void>,
  contentLength: number,
  sendFeedback: (str: string, value?: number) => void,
  increasePlaylistProgress: (value: number) => void = () => {},
) {
  const chunks = [];
  let downloaded = 0;
  for await (const chunk of stream) {
    downloaded += chunk.length;
    chunks.push(chunk);
    const ratio = downloaded / contentLength;
    const progress = Math.floor(ratio * 100);
    sendFeedback(
      t('plugins.downloader.backend.feedback.download-progress', {
        percent: progress,
      }),
      ratio,
    );
    increasePlaylistProgress(ratio);
  }
  return chunks;
}

async function iterableStreamToProcessedUint8Array(
  stream: AsyncGenerator<Uint8Array, void>,
  extension: string,
  metadata: CustomSongInfo,
  contentLength: number,
  sendFeedback: (str: string, value?: number) => void,
  increasePlaylistProgress: (value: number) => void = () => {},
): Promise<Uint8Array> {
  const native = loadNative();
  if (!native) throw new Error('Could not load the native module');

  // shortcut: the whole download is held in memory, more than once while it is
  // converted. Convert it as a stream if hour-long downloads run out of memory.
  const input = Buffer.concat(
    await downloadChunks(
      stream,
      contentLength,
      sendFeedback,
      increasePlaylistProgress,
    ),
  );

  if (extension === 'mp3') {
    sendFeedback(t('plugins.downloader.backend.feedback.converting'), 2);
    return native.convertToMp3(input);
  }

  if (extension === 'm4a' || extension === 'mp4') {
    sendFeedback(t('plugins.downloader.backend.feedback.saving'), 2);
    const cover = await getCoverBuffer(metadata.imageSrc ?? '');
    return native.tagMp4(input, {
      title: metadata.title,
      artist: metadata.artist,
      album: metadata.album || undefined,
      track: metadata.trackId ? Number(metadata.trackId) : undefined,
      cover: cover ?? undefined,
    });
  }

  return input;
}

// The file is still worth saving without a cover.
const getCoverBuffer = async (url: string) => {
  try {
    const nativeImage = cropMaxWidth(await getImage(url));
    return nativeImage && !nativeImage.isEmpty() ? nativeImage.toPNG() : null;
  } catch (error: unknown) {
    console.warn('Could not get the cover:', error);
    return null;
  }
};

async function writeID3(
  buffer: Buffer,
  metadata: CustomSongInfo,
  sendFeedback: (str: string, value?: number) => void,
) {
  try {
    sendFeedback(t('plugins.downloader.backend.feedback.writing-id3'));
    const tags: NodeID3.Tags = {};

    // Create the metadata tags
    tags.title = metadata.title;
    tags.artist = metadata.artist;

    if (metadata.album) {
      tags.album = metadata.album;
    }

    const coverBuffer = await getCoverBuffer(metadata.imageSrc ?? '');
    if (coverBuffer) {
      tags.image = {
        mime: 'image/png',
        type: {
          id: NodeID3.TagConstants.AttachedPicture.PictureType.FRONT_COVER,
        },
        description: 'thumbnail',
        imageBuffer: coverBuffer,
      };
    }

    if (metadata.trackId) {
      tags.trackNumber = metadata.trackId;
    }

    return NodeID3.write(tags, buffer);
  } catch (error: unknown) {
    sendError(error as Error, `${metadata.artist} - ${metadata.title}`);
    return null;
  }
}

export async function downloadPlaylist(givenUrl?: string | URL) {
  try {
    givenUrl = new URL(givenUrl ?? '');
  } catch {
    givenUrl = new URL(win.webContents.getURL());
  }

  const playlistId =
    getPlaylistID(givenUrl) ||
    getPlaylistID(URL.parse(playingUrl ?? '') ?? undefined);

  if (!playlistId) {
    sendError(
      new Error(t('plugins.downloader.backend.feedback.playlist-id-not-found')),
    );
    return;
  }

  const sendFeedback = (message?: unknown) => sendFeedback_(win, message);

  console.log(
    t('plugins.downloader.backend.feedback.trying-to-get-playlist-id', {
      playlistId,
    }),
  );
  sendFeedback(t('plugins.downloader.backend.feedback.getting-playlist-info'));
  try {
    await ensureInnertube();
  } catch (error: unknown) {
    sendError(error as Error);
    return;
  }

  let playlist: YTMusic.Playlist;
  const items: YTNodes.MusicResponsiveListItem[] = [];
  try {
    playlist = await yt.music.getPlaylist(playlistId);
    if (playlist?.items) {
      const filteredItems = playlist.items.filter(
        (item): item is YTNodes.MusicResponsiveListItem =>
          item instanceof YTNodes.MusicResponsiveListItem,
      );

      items.push(...filteredItems);
    }
  } catch (error: unknown) {
    sendError(
      Error(
        t('plugins.downloader.backend.feedback.playlist-is-mix-or-private', {
          error: String(error),
        }),
      ),
    );
    return;
  }

  if (!playlist || !playlist.items || playlist.items.length === 0) {
    sendError(
      new Error(t('plugins.downloader.backend.feedback.playlist-is-empty')),
    );
    return;
  }

  const normalPlaylistTitle =
    playlist.header && 'title' in playlist.header
      ? playlist.header?.title?.text
      : undefined;
  const playlistTitle =
    normalPlaylistTitle ??
    playlist.page.contents_memo
      ?.get('MusicResponsiveListItemFlexColumn')
      ?.at(2)
      ?.as(YTNodes.MusicResponsiveListItemFlexColumn)?.title?.text ??
    'NO_TITLE';
  const isAlbum = !normalPlaylistTitle;

  try {
    while (playlist.has_continuation) {
      playlist = await playlist.getContinuation();

      const filteredItems = playlist.items.filter(
        (item): item is YTNodes.MusicResponsiveListItem =>
          item instanceof YTNodes.MusicResponsiveListItem,
      );

      items.push(...filteredItems);
    }
  } catch (error: unknown) {
    sendError(error as Error, playlistTitle);
    return;
  }

  if (items.length === 1) {
    sendFeedback(
      t('plugins.downloader.backend.feedback.playlist-has-only-one-song'),
    );
    await downloadSongFromId(items.at(0)!.id!);
    return;
  }

  let safePlaylistTitle = filenamify(playlistTitle, { replacement: ' ' });
  if (!is.macOS()) {
    safePlaylistTitle = safePlaylistTitle.normalize('NFC');
  }

  const folder = getFolder(config.downloadFolder ?? '');
  const playlistFolder = join(folder, safePlaylistTitle);
  if (existsSync(playlistFolder)) {
    if (!config.skipExisting) {
      sendError(
        new Error(
          t('plugins.downloader.backend.feedback.folder-already-exists', {
            playlistFolder,
          }),
        ),
      );
      return;
    }
  } else {
    mkdirSync(playlistFolder, { recursive: true });
  }

  dialog.showMessageBox(win, {
    type: 'info',
    buttons: [
      t('plugins.downloader.backend.dialog.start-download-playlist.buttons.ok'),
    ],
    title: t('plugins.downloader.backend.dialog.start-download-playlist.title'),
    message: t(
      'plugins.downloader.backend.dialog.start-download-playlist.message',
      {
        playlistTitle,
      },
    ),
    detail: t(
      'plugins.downloader.backend.dialog.start-download-playlist.detail',
      {
        playlistSize: items.length,
      },
    ),
  });

  if (is.dev()) {
    console.log(
      t('plugins.downloader.backend.feedback.downloading-playlist', {
        playlistTitle,
        playlistSize: items.length,
        playlistId,
      }),
    );
  }

  win.setProgressBar(2); // Starts with indefinite bar

  setBadge(items.length);

  let counter = 1;

  const progressStep = 1 / items.length;

  const increaseProgress = (itemPercentage: number) => {
    const currentProgress = (counter - 1) / (items.length ?? 1);
    const newProgress = currentProgress + progressStep * itemPercentage;
    win.setProgressBar(newProgress);
  };

  try {
    for (const song of items) {
      sendFeedback(
        t('plugins.downloader.backend.feedback.downloading-counter', {
          current: counter,
          total: items.length,
        }),
      );
      const trackId = isAlbum ? counter : undefined;
      await downloadSongFromId(
        song.id!,
        playlistFolder,
        trackId?.toString(),
        increaseProgress,
      ).catch((error) =>
        sendError(
          new Error(
            t('plugins.downloader.backend.feedback.error-while-downloading', {
              author: song.author!.name,
              title: song.title!,
              error: String(error),
            }),
          ),
        ),
      );

      win.setProgressBar(counter / items.length);
      setBadge(items.length - counter);
      counter++;
    }
  } catch (error: unknown) {
    sendError(error as Error);
  } finally {
    win.setProgressBar(-1); // Close progress bar
    setBadge(0); // Close badge counter
    sendFeedback(); // Clear feedback
  }
}

// Playlist radio modifier needs to be cut from playlist ID
const INVALID_PLAYLIST_MODIFIER = 'RDAMPL';

const getPlaylistID = (aURL?: URL): string | null | undefined => {
  const result =
    aURL?.searchParams.get('list') || aURL?.searchParams.get('playlist');
  if (result?.startsWith(INVALID_PLAYLIST_MODIFIER)) {
    return result.slice(INVALID_PLAYLIST_MODIFIER.length);
  }

  return result;
};

const getVideoId = (url: URL | string): string | null => {
  const parsedUrl = URL.parse(url);
  if (!parsedUrl) return null;
  return parsedUrl.searchParams.get('v');
};

const getMetadata = (info: YTMusic.TrackInfo): CustomSongInfo => ({
  videoId: info.basic_info.id!,
  title: cleanupName(info.basic_info.title!),
  artist: cleanupName(info.basic_info.author!),
  album: info.player_overlays?.browser_media_session?.as(
    YTNodes.BrowserMediaSession,
  ).album?.text,
  imageSrc: info.basic_info.thumbnail?.find((t) => !t.url.endsWith('.webp'))
    ?.url,
  views: info.basic_info.view_count!,
  songDuration: info.basic_info.duration!,
  mediaType: MediaType.Audio,
});

// This is used to bypass age restrictions
const getAndroidTvInfo = async (id: string): Promise<YT.VideoInfo> => {
  // GetInfo 404s with the bypass, so we use getBasicInfo instead
  // that's fine as we only need the streaming data
  return await yt.getBasicInfo(id, {
    client: 'TV_EMBEDDED',
  });
};
