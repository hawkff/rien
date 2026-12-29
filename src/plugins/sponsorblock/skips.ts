import type { Segment } from './types';
import type { MusicPlayer } from '@/types/music-player';

const undoDuration = 10_000;

export const createSkips = () => {
  let player: MusicPlayer | undefined;
  let videoId: string | undefined;
  let segments: Segment[] = [];
  let replay: Segment | undefined;
  let dismiss: (() => void) | undefined;
  let detach: (() => void) | undefined;

  const reset = () => {
    dismiss?.();
    replay = undefined;
    videoId = undefined;
    segments = [];
  };

  // The first reply can arrive before the player hook, and the same song's
  // segments can arrive again while the skipped part is playing.
  const receive = (id: string, parts: Segment[]) => {
    if (!id || (player && player.getVideoData()?.video_id !== id)) return;
    if (!parts.length) return reset();
    if (videoId !== id) reset();
    videoId = id;
    segments = parts;
  };

  const stop = () => {
    reset();
    detach?.();
    detach = undefined;
    player = undefined;
  };

  const attach = (video: HTMLVideoElement, api: MusicPlayer, label: string) => {
    if (detach) stop();
    player = api;
    const doc = video.ownerDocument;
    const view = doc.defaultView!;
    const status = doc.createElement('div');
    status.setAttribute('role', 'status');
    doc.body.prepend(status);

    const checkSong = () => {
      if (videoId && videoId !== api.getVideoData()?.video_id) reset();
    };
    const canSeek = () => {
      checkSong();
      return (
        !!videoId &&
        video.isConnected &&
        Number.isFinite(video.duration) &&
        !doc.querySelector('#movie_player.ad-showing')
      );
    };
    const offerUndo = (segment: Segment) => {
      dismiss?.();
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'rien-sponsor-undo';
      button.textContent = label;
      button.onclick = () => {
        dismiss?.();
        if (!canSeek()) return;
        replay = segment;
        video.currentTime = segment[0];
      };
      status.append(button);
      dismiss = () => {
        view.clearTimeout(timer);
        button.onclick = null;
        button.remove();
        dismiss = undefined;
      };
      const timer = view.setTimeout(dismiss, undoDuration);
    };
    const skip = () => {
      if (!canSeek()) {
        dismiss?.();
        return;
      }
      const now = video.currentTime;
      if (replay && now >= replay[0] && now < replay[1]) return;
      replay = undefined;
      if (now >= video.duration) return;
      const segment = segments.find(
        ([start, end]) => now >= start && now < end,
      );
      if (!segment) return;
      const end = Math.min(segment[1], video.duration);
      video.currentTime = end;
      offerUndo([segment[0], end]);
      if (view.electronIs?.dev()) {
        console.log('SponsorBlock: skipping segment', segment);
      }
    };

    video.addEventListener('timeupdate', skip);
    video.addEventListener('emptied', reset);
    api.addEventListener('videodatachange', checkSong);
    detach = () => {
      video.removeEventListener('timeupdate', skip);
      video.removeEventListener('emptied', reset);
      api.removeEventListener('videodatachange', checkSong);
      status.remove();
    };
  };

  return { receive, attach, stop };
};
