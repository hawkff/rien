/**
 * Changes the pitch and keeps the tempo. It reads the sound a little behind the
 * input at `ratio` times the speed. When it runs into the input, or falls too
 * far behind it, it moves on to where the sound looks alike and fades over.
 *
 * It runs in an audio worklet as source text, so it uses nothing from outside.
 *
 * shortcut: raised treble over half the sample rate folds back, a low-pass
 * before the reading would remove it
 */
export const createPitchShifter = () => {
  const size = 16384;
  const fade = 512;
  // How far a jump goes, and how much around it is searched
  const jump = 1536;
  const search = 640;
  const nearest = 64;
  const farthest = nearest + jump * 2 + search;
  let rings: Float32Array[] = [];
  let written = 0;
  let from = 0;
  let read = 0;
  let fading = 0;

  const at = (ring: Float32Array, position: number) => {
    const whole = Math.floor(position);
    const part = position - whole;
    const a = ring[(whole - 1) & (size - 1)];
    const b = ring[whole & (size - 1)];
    const c = ring[(whole + 1) & (size - 1)];
    const d = ring[(whole + 2) & (size - 1)];
    // A cubic through the four samples around
    return (
      b +
      0.5 *
        part *
        (c -
          a +
          part * (2 * a - 5 * b + 4 * c - d + part * (3 * (b - c) + d - a)))
    );
  };

  // The offset near `target` where the sound ahead is most like the sound here
  const alike = (here: number, target: number) => {
    const ring = rings[0];
    let best = target;
    let most = -Infinity;
    for (let offset = -search; offset <= search; offset += 4) {
      const start = Math.floor(target) + offset;
      let same = 0;
      let power = 1e-9;
      for (let i = 0; i < fade; i += 4) {
        const there = ring[(start + i) & (size - 1)];
        same += there * ring[(Math.floor(here) + i) & (size - 1)];
        power += there * there;
      }
      const score = same / Math.sqrt(power);
      if (score > most) {
        most = score;
        best = target + offset;
      }
    }
    return best;
  };

  return (input: Float32Array[], output: Float32Array[], ratio: number) => {
    const length = output[0]?.length ?? 0;
    if (rings.length !== output.length) {
      rings = output.map(() => new Float32Array(size));
      written = size;
      read = written - nearest - jump - search;
      fading = 0;
    }
    for (let i = 0; i < length; i++) {
      for (let c = 0; c < rings.length; c++) {
        // One channel goes to both sides
        rings[c][written & (size - 1)] = (input[c] ?? input[0])?.[i] ?? 0;
      }
      written++;
      const behind = written - read;
      if (fading === 0) {
        // Far enough from the input to fade out before running into it
        const close = nearest + fade * Math.max(ratio - 1, 0);
        const target =
          ratio > 1 && behind < close + 4
            ? read - jump
            : ratio < 1 && behind > farthest
              ? read + jump
              : undefined;
        if (target !== undefined) {
          from = read;
          read = alike(read, target);
          fading = fade;
        }
      }
      const share = fading / fade;
      for (let c = 0; c < rings.length; c++) {
        let value = at(rings[c], read);
        if (fading) value += (at(rings[c], from) - value) * share;
        output[c][i] = value;
      }
      read += ratio;
      if (fading) {
        from += ratio;
        fading--;
      }
    }
  };
};

export const pitchRatio = (semitones: number) => 2 ** (semitones / 12);

const name = 'rien-pitch';
const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
const source = `registerProcessor('${name}', class extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, automationRate: 'k-rate' }];
  }
  constructor() { super(); this.shift = (${createPitchShifter.toString()})(); }
  process([input], [output], { ratio }) {
    this.shift(input, output, ratio[0]);
    return true;
  }
});`;

/** A node that changes the pitch of what goes through it */
export const createPitchNode = async (context: AudioContext) => {
  if (!loaded.has(context)) {
    const url = URL.createObjectURL(
      new Blob([source], { type: 'text/javascript' }),
    );
    loaded.set(
      context,
      context.audioWorklet
        .addModule(url)
        .finally(() => URL.revokeObjectURL(url)),
    );
  }
  await loaded.get(context);
  return new AudioWorkletNode(context, name, { outputChannelCount: [2] });
};
