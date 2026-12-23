/** The square H.264 stream nearest to `size` in a master playlist */
export const pickStream = (playlist: string, base: string, size = 768) => {
  const lines = playlist.split(/\r?\n/);
  const streams = lines.flatMap((line, at) => {
    const [, width, height] = /RESOLUTION=(\d+)x(\d+)/.exec(line) ?? [];
    if (!line.startsWith('#EXT-X-STREAM-INF') || !line.includes('avc1')) {
      return [];
    }
    if (!width || width !== height || !lines[at + 1]) return [];
    const rate = Number(/[:,]BANDWIDTH=(\d+)/.exec(line)?.[1] ?? 0);
    return [{ off: Math.abs(Number(width) - size), rate, file: lines[at + 1] }];
  });
  streams.sort((a, b) => a.off - b.off || b.rate - a.rate);
  return streams[0] && new URL(streams[0].file, base).href;
};

/** The one file a stream's playlist cuts its pieces from */
export const streamFile = (playlist: string, base: string) => {
  const file = /#EXT-X-MAP:URI="([^"]+)"/.exec(playlist)?.[1];
  return file && new URL(file, base).href;
};
