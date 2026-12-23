import { test, expect } from '@playwright/test';

import { pickStream, streamFile } from './hls';

const base = 'https://video.example/a/P1_default.m3u8';
const stream = (size: string, codec: string, rate: number, file: string) =>
  `#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=1,BANDWIDTH=${rate},CODECS="${codec}",RESOLUTION=${size}\n${file}`;

test('picks the square H.264 stream near the cover size, and its file', () => {
  const master = [
    '#EXTM3U',
    '#EXT-X-I-FRAME-STREAM-INF:CODECS="avc1.1",RESOLUTION=768x768,URI="frames.m3u8"',
    stream('360x360', 'avc1.64001f', 300, 'small.m3u8'),
    stream('768x768', 'hvc1.2', 900, 'hevc.m3u8'),
    stream('768x768', 'avc1.64001f', 800, 'low.m3u8'),
    stream('768x768', 'avc1.64001f', 900, 'https://cdn.example/b/fit.m3u8'),
    stream('1080x1080', 'avc1.640020', 2000, 'large.m3u8'),
  ].join('\n');
  expect(pickStream(master, base)).toBe('https://cdn.example/b/fit.m3u8');
  // A tall video is another kind of picture
  expect(
    pickStream(stream('1080x1920', 'avc1.1', 1, 'tall.m3u8'), base),
  ).toBeUndefined();
  expect(
    streamFile(
      '#EXTM3U\n#EXT-X-MAP:URI="v-.mp4",BYTERANGE="898@0"\n',
      'https://cdn.example/b/fit.m3u8',
    ),
  ).toBe('https://cdn.example/b/v-.mp4');
  expect(streamFile('#EXTM3U', base)).toBeUndefined();
});
