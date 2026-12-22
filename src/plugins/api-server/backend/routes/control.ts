import { createRoute, z } from '@hono/zod-openapi';
import { ipcMain } from 'electron';

import { getSongControls } from '@/providers/song-controls';
import {
  LikeType,
  type RepeatMode,
  type VolumeState,
} from '@/types/datahost-get-state';

import { API_VERSION } from '../api-version';
import { type Json, parseQueue } from '../browse';
import { within } from '../page';
import {
  AddSongToQueueSchema,
  ErrorSchema,
  MoveSongInQueueSchema,
  QueueItemsSchema,
  QueueParamsSchema,
  SearchSchema,
  SecondsSchema,
  SetFullscreenSchema,
  SetQueueIndexSchema,
  SetVolumeSchema,
  SongInfoSchema,
  SwitchRepeatSchema,
  type ResponseSongInfo,
} from '../scheme';

import type { APIServerConfig } from '../../config';
import type { HonoApp } from '../types';
import type { SongInfo } from '@/providers/song-info';
import type { BackendContext } from '@/types/contexts';
import type { QueueResponse } from '@/types/music-player-desktop-internal';
import type { Context } from 'hono';

const path = <P extends string>(name: P) =>
  `/api/${API_VERSION}/${name}` as const;
const json = <T>(schema: T, description = 'Success') => ({
  description,
  content: { 'application/json': { schema } },
});
const done = { 204: { description: 'Success' } };
// What a route that asks the page answers when the page doesn't, as while it
// loads
const pageSilent = {
  503: json(ErrorSchema, 'The page did not answer in time'),
};
const noAnswer = { error: 'The page did not answer in time; try again' };

// The page's answer to a question over IPC, or undefined when none comes in
// time. The answer comes wrapped: the page may answer undefined itself.
const fromPage = <T>(channel: string, ask: () => void, ms = 10_000) =>
  new Promise<{ answer: T } | undefined>((resolve) => {
    const listener = (_: unknown, answer: T) => {
      clearTimeout(timer);
      resolve({ answer });
    };
    const timer = setTimeout(() => {
      ipcMain.removeListener(channel, listener);
      resolve(undefined);
    }, ms);
    ipcMain.once(channel, listener);
    ask();
  });

const songInfoRoute = {
  method: 'get',
  summary: 'get current song info',
  description: 'Get the current song info',
  responses: {
    200: json(SongInfoSchema),
    204: { description: 'No song info' },
  },
} as const;
const queueInfoRoute = {
  method: 'get',
  summary: 'get current queue info',
  description: 'Get the current queue info',
  responses: {
    200: json(z.object({})),
    204: { description: 'No queue info' },
    ...pageSilent,
  },
} as const;

const routes = {
  getLikeState: createRoute({
    method: 'get',
    path: path('like-state'),
    summary: 'get like state',
    description: 'Get the current like state',
    responses: {
      200: json(z.object({ state: z.enum(LikeType).nullable() })),
    },
  }),
  getShuffleState: createRoute({
    method: 'get',
    path: path('shuffle'),
    summary: 'get shuffle state',
    description: 'Get the current shuffle state',
    responses: {
      200: json(z.object({ state: z.boolean().nullable() })),
      ...pageSilent,
    },
  }),
  repeatMode: createRoute({
    method: 'get',
    path: path('repeat-mode'),
    summary: 'get current repeat mode',
    description: 'Get the current repeat mode (NONE, ALL, ONE)',
    responses: {
      200: json(z.object({ mode: z.enum(['ONE', 'NONE', 'ALL']).nullable() })),
    },
  }),
  getVolumeState: createRoute({
    method: 'get',
    path: path('volume'),
    summary: 'get volume state',
    description: 'Get the current volume state of the player',
    responses: {
      200: json(z.object({ state: z.number(), isMuted: z.boolean() })),
    },
  }),
  getFullscreenState: createRoute({
    method: 'get',
    path: path('fullscreen'),
    summary: 'get fullscreen state',
    description: 'Get the current fullscreen state',
    responses: { 200: json(z.object({ state: z.boolean() })), ...pageSilent },
  }),
  oldQueueInfo: createRoute({
    ...queueInfoRoute,
    deprecated: true,
    path: path('queue-info'),
  }),
  queueInfo: createRoute({ ...queueInfoRoute, path: path('queue') }),
  oldSongInfo: createRoute({
    ...songInfoRoute,
    deprecated: true,
    path: path('song-info'),
  }),
  songInfo: createRoute({ ...songInfoRoute, path: path('song') }),
  nextSongInfo: createRoute({
    method: 'get',
    path: path('queue/next'),
    summary: 'get next song info',
    description:
      'Get information about the next song in the queue (relative index +1)',
    responses: {
      200: json(SongInfoSchema),
      204: { description: 'No next song in queue' },
      ...pageSilent,
    },
  }),
  songCover: createRoute({
    method: 'get',
    path: path('song/cover'),
    summary: 'get the current cover',
    description: "The current song's cover as PNG",
    responses: {
      200: {
        description: 'Success',
        content: {
          'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        },
      },
      204: { description: 'No song or no cover' },
    },
  }),
  queueItems: createRoute({
    method: 'get',
    path: path('queue/items'),
    summary: 'get the queue as plain items',
    description:
      'The queue as plain items, the same as the browse routes give, with the index of the song that plays',
    responses: { 200: json(QueueItemsSchema), ...pageSilent },
  }),
  playerState: createRoute({
    method: 'get',
    path: path('player-state'),
    summary: 'compare the player with the song info',
    description:
      "What the page's player itself plays, the queue's selected song and the page's video elements, next to the song info Rien keeps, to tell when they drift apart",
    responses: {
      200: json(z.object({ page: z.unknown(), song: z.unknown() })),
      ...pageSilent,
    },
  }),
  moveSongInQueue: createRoute({
    method: 'patch',
    path: path('queue/{index}'),
    summary: 'move song in queue',
    description: 'Move a song in the queue',
    request: {
      params: QueueParamsSchema,
      body: json(MoveSongInQueueSchema, 'index to move the song to'),
    },
    responses: done,
  }),
  removeSongFromQueue: createRoute({
    method: 'delete',
    path: path('queue/{index}'),
    summary: 'remove song from queue',
    description: 'Remove a song from the queue',
    request: { params: QueueParamsSchema },
    responses: done,
  }),
  search: createRoute({
    method: 'post',
    path: path('search'),
    summary: 'search for a song',
    description: 'search for a song',
    request: { body: json(SearchSchema, 'search query') },
    responses: { 200: json(z.object({})) },
  }),
};

type PromiseOrValue<T> = T | Promise<T>;

export const register = (
  app: HonoApp,
  { window }: BackendContext<APIServerConfig>,
  songInfoGetter: () => PromiseOrValue<SongInfo | undefined>,
  repeatModeGetter: () => PromiseOrValue<RepeatMode | undefined>,
  likeTypeGetter: () => PromiseOrValue<LikeType | undefined>,
  volumeStateGetter: () => PromiseOrValue<VolumeState | undefined>,
) => {
  const controller = getSongControls(window);

  // Routes that pass a command on and answer 204
  const command = (
    name: string,
    summary: string,
    description: string,
    run: () => void,
    method: 'post' | 'delete' = 'post',
  ) =>
    app.openapi(
      createRoute({
        method,
        path: path(name),
        summary,
        description,
        responses: done,
      }),
      (ctx) => {
        run();
        return ctx.body(null, 204);
      },
    );
  const commandWith = <S extends z.ZodType>(
    name: string,
    summary: string,
    description: string,
    [schema, about]: [S, string],
    run: (body: z.output<S>) => void,
    method: 'post' | 'patch' = 'post',
  ) =>
    app.openapi(
      createRoute({
        method,
        path: path(name),
        summary,
        description,
        request: { body: json<z.ZodType>(schema, about) },
        responses: done,
      }),
      (ctx) => {
        run(ctx.req.valid('json') as z.output<S>);
        return ctx.body(null, 204);
      },
    );

  command(
    'previous',
    'play previous song',
    'Plays the previous song in the queue',
    () => controller.previous(),
  );
  command('next', 'play next song', 'Plays the next song in the queue', () =>
    controller.next(),
  );
  command('play', 'Play', 'Change the state of the player to play', () =>
    controller.play(),
  );
  command('pause', 'Pause', 'Change the state of the player to pause', () =>
    controller.pause(),
  );
  command(
    'toggle-play',
    'Toggle play/pause',
    'Change the state of the player to play if paused, or pause if playing',
    () => controller.playPause(),
  );
  command('like', 'like song', 'Set the current song as liked', () =>
    controller.like(),
  );
  command('dislike', 'dislike song', 'Set the current song as disliked', () =>
    controller.dislike(),
  );
  command('shuffle', 'shuffle', 'Shuffle the queue', () =>
    controller.shuffle(),
  );
  command(
    'toggle-mute',
    'toggle mute',
    'Toggle the mute state of the player',
    () => controller.muteUnmute(),
  );
  command(
    'queue',
    'clear queue',
    'Clear the queue',
    () => controller.clearQueue(),
    'delete',
  );
  commandWith(
    'seek-to',
    'seek',
    'Seek to a specific time in the current song',
    [SecondsSchema, 'seconds to seek to'],
    ({ seconds }) => controller.seekTo(seconds),
  );
  commandWith(
    'go-back',
    'go back',
    'Move the current song back by a number of seconds',
    [SecondsSchema, 'seconds to go back'],
    ({ seconds }) => controller.goBack(seconds),
  );
  commandWith(
    'go-forward',
    'go forward',
    'Move the current song forward by a number of seconds',
    [SecondsSchema, 'seconds to go forward'],
    ({ seconds }) => controller.goForward(seconds),
  );
  commandWith(
    'switch-repeat',
    'switch repeat',
    'Switch the repeat mode',
    [SwitchRepeatSchema, 'number of times to click the repeat button'],
    ({ iteration }) => controller.switchRepeat(iteration),
  );
  commandWith(
    'volume',
    'set volume',
    'Set the volume of the player',
    [SetVolumeSchema, 'volume to set'],
    ({ volume }) => controller.setVolume(volume),
  );
  commandWith(
    'fullscreen',
    'set fullscreen',
    'Set the fullscreen state of the player',
    [SetFullscreenSchema, 'fullscreen state'],
    ({ state }) => controller.setFullscreen(state),
  );
  commandWith(
    'queue',
    'add song to queue',
    'Add a song to the queue',
    [AddSongToQueueSchema, 'video id of the song to add'],
    ({ videoId, videoIds, insertPosition }) =>
      controller.addSongToQueue(videoIds ?? [videoId!], insertPosition),
  );
  commandWith(
    'queue',
    'set queue index',
    'Set the current index of the queue',
    [SetQueueIndexSchema, 'index to move the song to'],
    ({ index }) => controller.setQueueIndex(index),
    'patch',
  );

  app.openapi(routes.moveSongInQueue, (ctx) => {
    controller.moveSongInQueue(
      Number(ctx.req.param('index')),
      ctx.req.valid('json').toIndex,
    );
    return ctx.body(null, 204);
  });
  app.openapi(routes.removeSongFromQueue, (ctx) => {
    controller.removeSongFromQueue(Number(ctx.req.param('index')));
    return ctx.body(null, 204);
  });

  app.openapi(routes.getLikeState, async (ctx) =>
    ctx.json({ state: (await likeTypeGetter()) ?? null }, 200),
  );
  app.openapi(routes.repeatMode, async (ctx) =>
    ctx.json({ mode: (await repeatModeGetter()) ?? null }, 200),
  );
  app.openapi(routes.getVolumeState, async (ctx) =>
    ctx.json((await volumeStateGetter()) ?? { state: 0, isMuted: false }, 200),
  );
  app.openapi(routes.getShuffleState, async (ctx) => {
    const shuffle = await fromPage<boolean | undefined>(
      'peard:get-shuffle-response',
      () => controller.requestShuffleInformation(),
    );
    if (!shuffle) return ctx.json(noAnswer, 503);
    return ctx.json({ state: !!shuffle.answer }, 200);
  });
  app.openapi(routes.getFullscreenState, async (ctx) => {
    const fullscreen = await fromPage<boolean | undefined>(
      'peard:set-fullscreen',
      () => controller.requestFullscreenInformation(),
    );
    if (!fullscreen) return ctx.json(noAnswer, 503);
    return ctx.json({ state: !!fullscreen.answer }, 200);
  });

  const songInfo = async (ctx: Context) => {
    const info = await songInfoGetter();
    if (!info) return ctx.body(null, 204);
    const body = { ...info };
    delete body.image;
    return ctx.json(body satisfies ResponseSongInfo, 200);
  };
  app.openapi(routes.oldSongInfo, songInfo);
  app.openapi(routes.songInfo, songInfo);
  app.openapi(routes.songCover, async (ctx) => {
    const png = (await songInfoGetter())?.image?.toPNG();
    if (!png?.length) return ctx.body(null, 204);
    ctx.header('Content-Type', 'image/png');
    return ctx.body(new Uint8Array(png), 200);
  });

  // Read-only: what the page's player plays, beside the song info
  const readPlayer = `(() => {
    const player = document.querySelector('#movie_player');
    const data = player?.getVideoData?.();
    const queue = document.querySelector('#queue')?.queue?.store?.store?.getState?.().queue;
    const song = (item) => item && (item.playlistPanelVideoRenderer ?? item.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer);
    const items = queue?.items ?? [];
    const selected = items.findIndex((item) => song(item)?.selected);
    return {
      player: { videoId: data?.video_id ?? null, title: data?.title ?? null, time: player?.getCurrentTime?.() ?? null, duration: player?.getDuration?.() ?? null, state: player?.getPlayerState?.() ?? null, ad: !!player?.classList.contains('ad-showing') },
      queue: { length: items.length, selected, selectedId: song(items[selected])?.videoId ?? null },
      videos: [...document.querySelectorAll('video')].map((video) => ({ time: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : null, paused: video.paused, ended: video.ended, inPlayer: !!player?.contains(video) })),
      path: location.pathname + location.search,
    };
  })()`;
  app.openapi(routes.playerState, async (ctx) => {
    const page: unknown = await within(
      window.webContents.executeJavaScript(readPlayer).catch(() => null),
      5_000,
      null,
    );
    if (!page) return ctx.json(noAnswer, 503);
    const info = await songInfoGetter();
    const song = info && {
      title: info.title,
      videoId: info.videoId,
      elapsedSeconds: info.elapsedSeconds,
      songDuration: info.songDuration,
      isPaused: info.isPaused,
    };
    return ctx.json({ page, song: song ?? null }, 200);
  });

  // Queue
  const askQueue = () =>
    fromPage<QueueResponse | undefined>('peard:get-queue-response', () =>
      controller.requestQueueInformation(),
    );
  const queueInfo = async (ctx: Context) => {
    const asked = await askQueue();
    if (!asked) return ctx.json(noAnswer, 503);
    return asked.answer ? ctx.json(asked.answer, 200) : ctx.body(null, 204);
  };
  app.openapi(routes.oldQueueInfo, queueInfo);
  app.openapi(routes.queueInfo, queueInfo);

  app.openapi(routes.queueItems, async (ctx) => {
    const asked = await askQueue();
    if (!asked) return ctx.json(noAnswer, 503);
    return ctx.json(parseQueue((asked.answer ?? {}) as Json), 200);
  });

  app.openapi(routes.nextSongInfo, async (ctx) => {
    const asked = await askQueue();
    if (!asked) return ctx.json(noAnswer, 503);
    const songs = (asked.answer?.items ?? []).map(
      (item) =>
        item.playlistPanelVideoRenderer ||
        item.playlistPanelVideoWrapperRenderer?.primaryRenderer
          ?.playlistPanelVideoRenderer,
    );
    const next = songs[songs.findIndex((song) => song?.selected === true) + 1];
    if (!next) return ctx.body(null, 204);
    ctx.status(200);
    return ctx.json({
      title: next.title?.runs?.[0]?.text,
      videoId: next.videoId,
      thumbnail: next.thumbnail,
      lengthText: next.lengthText,
      shortBylineText: next.shortBylineText,
    });
  });

  app.openapi(routes.search, async (ctx) => {
    const { query, params, continuation } = ctx.req.valid('json');
    const response = await controller.search(query, params, continuation);
    return ctx.json(response ?? {}, 200);
  });
};
