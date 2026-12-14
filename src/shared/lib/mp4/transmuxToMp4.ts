import { Transmuxer } from 'mux.js/lib/mp4/transmuxer';
import { patchDuration } from './patchDuration';

/**
 * Remuxes MPEG-TS segments (H.264, with or without AAC audio) into one fragmented MP4 on the main thread.
 * mux.js marks the duration "unknown", so `durationSeconds` (the playlist's `#EXTINF` sum) is written
 * into the MP4's headers for desktop players; browsers take the length from the fragments either way.
 */
export function transmuxToMp4(segments: readonly Uint8Array[], durationSeconds: number): Blob {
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
  return new Blob([patchDuration(initSegment, durationSeconds), ...fragments], { type: 'video/mp4' });
}
