// Spotify speaks protobuf: a field is a tag, a length and its bytes. The request
// is { tracks: [{ uri }] }.
const field = (bytes: Uint8Array) => [0x0a, bytes.length, ...bytes];

export const canvasRequest = (trackId: string) =>
  new Uint8Array(
    field(
      new Uint8Array(
        field(new TextEncoder().encode(`spotify:track:${trackId}`)),
      ),
    ),
  );

/** The video's address in the answer. Some canvases are still pictures. */
export const canvasIn = (answer: Uint8Array) =>
  /https:\/\/canvaz\.scdn\.co\/[\w./-]+?\.mp4/.exec(
    new TextDecoder('latin1').decode(answer),
  )?.[0];
