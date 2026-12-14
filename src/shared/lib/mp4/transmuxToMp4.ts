import { Transmuxer } from 'mux.js/lib/mp4/transmuxer';

/**
 * Remuxes MPEG-TS segments (H.264, with or without AAC audio) into one fragmented MP4 on the main thread.
 * The MP4's duration headers still read "unknown"; players take the length from the fragments.
 */
export function transmuxToMp4(segments: readonly Uint8Array[]): Blob {
  const transmuxer = new Transmuxer({ remux: true });
  let initSegment: Uint8Array<ArrayBuffer> | undefined;
  const fragments: Uint8Array<ArrayBuffer>[] = [];
  let done = false;

  transmuxer.on('data', (segment) => {
    initSegment ??= segment.initSegment;
    fragments.push(segment.data);
  });
  transmuxer.on('done', () => {
    done = true;
  });

  for (const segment of segments) {
    transmuxer.push(segment);
  }
  transmuxer.flush();

  if (!done || initSegment === undefined) {
    throw new Error('mux.js produced no MP4 from the MPEG-TS segments');
  }
  return new Blob([initSegment, ...fragments], { type: 'video/mp4' });
}
