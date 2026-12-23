import type { MusicPlayer } from '@/types/music-player';

const patience = 8000;
// For each song, across reloads: a song that is really gone must not go through
// every exit
const tries = 5;
const key = 'rien-stuck-song';

/**
 * The site can answer a song's request and then refuse its stream, or call the
 * song unavailable, on an exit it distrusts. The player waits forever. A song
 * that waits without moving goes on from the same second through Rien's next
 * proxy exit; without exits it loads once more. The site remembers a refusal for
 * the page, so a refused song needs the page anew.
 */
export const leaveStuckSongs = (
  api: Pick<
    MusicPlayer,
    | 'getVideoData'
    | 'getCurrentTime'
    | 'getPlayerState'
    | 'getPlayerResponse'
    | 'loadVideoById'
    | 'getUserPlaybackQualityPreference'
  >,
  nextExit: () => Promise<boolean>,
  reload: () => void,
  memory: Pick<Storage, 'getItem' | 'setItem'> = sessionStorage,
  now = Date.now,
) => {
  let video: string | undefined;
  let time = 0;
  let since = now();
  let tried = 0;
  let again = false;
  // "ID tries"; an ID holds no space
  const recall = (id?: string) => {
    const [song, count] = memory.getItem(key)?.split(' ') ?? [];
    return song === id ? Number(count) : 0;
  };
  let asking = false;
  return async () => {
    if (asking) return;
    const id = api.getVideoData()?.video_id;
    const at = api.getCurrentTime();
    if (id !== video) {
      video = id;
      tried = recall(id);
      again = false;
      since = now();
    }
    const refused =
      api.getPlayerResponse()?.playabilityStatus?.status === 'UNPLAYABLE';
    // 3 is buffering
    if (!id || at !== time || !(refused || api.getPlayerState() === 3)) {
      time = at;
      since = now();
      return;
    }
    if (now() - since < patience || tried >= tries) return;
    asking = true;
    const moved = await nextExit().catch(() => false);
    asking = false;
    since = now();
    // Only a move counts: exits may come later, such as Tor's
    if (moved) memory.setItem(key, `${id} ${++tried}`);
    // The song may play, or the listener paused or left it, by now
    const left = api.getVideoData()?.video_id !== id;
    if (left || api.getCurrentTime() !== at || api.getPlayerState() === 2) {
      return;
    }
    if (refused) {
      if (moved) reload();
    } else if (moved || !again) {
      again = true;
      api.loadVideoById(id, at, api.getUserPlaybackQualityPreference());
    }
  };
};
