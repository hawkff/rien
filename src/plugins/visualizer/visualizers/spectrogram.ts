import { addAudioEffect, getAudioContext } from '@/providers/audio-output';

export const createSpectrogram = (
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
) => {
  const audio = getAudioContext();
  const context = canvas.getContext('2d', { alpha: false });
  if (!audio || !context) return;

  const analyser = audio.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.3;
  analyser.maxDecibels = -15;
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const interval = 1000 / 30;
  const visibility = { opacityProperty: true, visibilityProperty: true };
  let column: ImageData | undefined;
  let frame = 0;
  let last = 0;
  let visible = false;
  let remove: (() => void) | undefined;

  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    if (!column || now - last < interval) return;
    last = now - ((now - last) % interval);
    if (!canvas.checkVisibility(visibility)) return;

    analyser.getByteFrequencyData(bins);
    const { data, height } = column;
    let start = 0;
    for (let row = 0; row < height; row++) {
      // Give bass more room and keep narrow peaks in the wider treble bands.
      const end = Math.floor(bins.length * ((row + 1) / height) ** 2);
      let level = bins[start];
      for (let bin = start + 1; bin < end; bin++) {
        level = Math.max(level, bins[bin]);
      }
      start = end;
      const pixel = (height - 1 - row) * 4;
      data[pixel] = level * 2 - 96;
      data[pixel + 1] = level * 3 - 510;
      data[pixel + 2] = Math.min(level, 255 - level) * 2;
      data[pixel + 3] = 255;
    }
    context.drawImage(canvas, -1, 0);
    context.putImageData(column, canvas.width - 1, 0);
  };

  const events = new AbortController();
  const { signal } = events;
  const stop = () => {
    if (!remove) return;
    cancelAnimationFrame(frame);
    remove();
    remove = undefined;
  };
  const update = () => {
    if (
      signal.aborted ||
      !visible ||
      document.hidden ||
      !column ||
      video.paused ||
      video.ended
    ) {
      stop();
    } else if (!remove) {
      // The shared output chain passes audio through the analyser unchanged.
      remove = addAudioEffect([analyser]);
      frame = requestAnimationFrame(draw);
    }
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  observer.observe(canvas);
  document.addEventListener('visibilitychange', update, { signal });
  video.addEventListener('playing', update, { signal });
  for (const event of ['pause', 'ended', 'waiting']) {
    video.addEventListener(event, stop, { signal });
  }
  const clear = () => context.clearRect(0, 0, canvas.width, canvas.height);
  video.addEventListener('peard:src-changed', clear, { signal });
  video.addEventListener(
    'loadstart',
    () => {
      stop();
      clear();
    },
    { signal },
  );

  return {
    resize(width: number, height: number) {
      column = width && height ? context.createImageData(1, height) : undefined;
      update();
    },
    destroy() {
      events.abort();
      observer.disconnect();
      stop();
    },
  };
};
