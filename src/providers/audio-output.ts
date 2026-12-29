// The end of the page's sound: what plugins connect to the context's
// destination passes through here, then through the effects in their order.
let page: AudioContext | undefined;
let input: GainNode | undefined;
let speakers: AudioNode | undefined;
const effects = new Set<AudioNode[]>();

const connect = () => {
  if (!input || !speakers) return;
  const nodes = [input, ...[...effects].flat(), speakers];
  nodes.slice(0, -1).forEach((node, at) => {
    node.disconnect();
    node.connect(nodes[at + 1]);
  });
};

/** The page's audio context, there before the plugins' player hooks run */
export const getAudioContext = () => page;

export const setupAudioOutput = (context: AudioContext) => {
  page = context;
  speakers = context.destination;
  input = context.createGain();
  connect();
  Object.defineProperty(context, 'destination', { value: input });
};

// A plugin switched on mid-song missed the most recent canplaythrough event.
let readyAudio: Compressor | undefined;
export const getReadyAudio = () => readyAudio;
export const notifyAudioReady = (detail: Compressor) => {
  readyAudio = detail;
  document.dispatchEvent(new CustomEvent('peard:audio-can-play', { detail }));
};

/** Adds nodes to the end of the sound; returns their removal */
export const addAudioEffect = (nodes: AudioNode[]) => {
  effects.add(nodes);
  connect();
  return () => {
    if (!effects.delete(nodes)) return;
    for (const node of nodes) node.disconnect();
    connect();
  };
};
