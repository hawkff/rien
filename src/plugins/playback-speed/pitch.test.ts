import { test, expect } from '@playwright/test';

import { createPitchShifter, pitchRatio } from './pitch';

const rate = 48_000;
// The frequency and loudness of a tone after the shift, and its largest step
const shifted = (hz: number, ratio: number) => {
  const shift = createPitchShifter();
  const out: number[] = [];
  for (let block = 0; block < 750; block++) {
    const input = Float32Array.from({ length: 128 }, (_, i) =>
      Math.sin((2 * Math.PI * hz * (block * 128 + i)) / rate),
    );
    const output = [new Float32Array(128)];
    shift([input], output, ratio);
    out.push(...output[0]);
  }
  const tail = out.slice(rate / 2);
  let crossings = 0;
  let step = 0;
  for (let i = 1; i < tail.length; i++) {
    if (tail[i - 1] < 0 && tail[i] >= 0) crossings++;
    step = Math.max(step, Math.abs(tail[i] - tail[i - 1]));
  }
  return {
    hz: (crossings * rate) / tail.length,
    level: Math.sqrt(tail.reduce((sum, x) => sum + x * x, 0) / tail.length),
    step,
  };
};

test('a mono song stays on both sides', () => {
  const shift = createPitchShifter();
  const output = [new Float32Array(128), new Float32Array(128)];
  for (let block = 0; block < 100; block++) {
    const input = Float32Array.from({ length: 128 }, (_, i) =>
      Math.sin(block * 128 + i),
    );
    shift([input], output, pitchRatio(3));
  }
  expect(output[1]).toEqual(output[0]);
  expect(Math.max(...output[1])).toBeGreaterThan(0.1);
});

for (const semitones of [-12, -5, -1, 1, 4, 12]) {
  test(`a tone moves by ${semitones} semitones, without clicks or gaps`, () => {
    const ratio = pitchRatio(semitones);
    const tone = shifted(440, ratio);
    expect(Math.abs(tone.hz / (440 * ratio) - 1)).toBeLessThan(0.01);
    expect(tone.level).toBeGreaterThan(0.65);
    expect(tone.level).toBeLessThan(0.75);
    // A sine's own largest step, and a little for the fades
    expect(tone.step).toBeLessThan(((2 * Math.PI * 440 * ratio) / rate) * 1.5);
  });
}
