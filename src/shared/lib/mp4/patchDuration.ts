import { type Box, boxesIn, childOf, childrenOf, fieldAt, type FieldOffset, FULL_BOX_HEADER_SIZE, isVersion1 } from './boxes';
import { trackDurations } from './trackDurations';

const MAX_UINT32 = 0xffffffff;

// Field offsets after the version and flags (version 0: 32-bit times; version 1: 64-bit times).
/** `mvhd`, `mdhd`: creation and modification times, then the timescale. */
const MVHD_MDHD_TIMESCALE: FieldOffset = { v0: 8, v1: 16 };
/** `mvhd`, `mdhd`: right after the timescale. */
const MVHD_MDHD_DURATION: FieldOffset = { v0: 12, v1: 20 };
/** `tkhd`: creation and modification times, then the track ID. */
const TKHD_TRACK_ID: FieldOffset = { v0: 8, v1: 16 };
/** `tkhd`: after the track ID and 4 reserved bytes. */
const TKHD_DURATION: FieldOffset = { v0: 16, v1: 24 };

/** `mehd` version 0: size, type, version and flags, then a 32-bit `fragment_duration`. */
const MEHD_SIZE = 8 + FULL_BOX_HEADER_SIZE + 4;

/**
 * Writes `ticks` into a full box's duration field: 64 bits in a version-1 box, 32 in a version-0
 * box, where a duration too long for the field is left as is.
 */
function writeDuration(view: DataView, fullBox: Box, field: FieldOffset, ticks: number): void {
  if (isVersion1(view, fullBox)) {
    view.setBigUint64(fieldAt(view, fullBox, field), BigInt(ticks));
  } else if (ticks < MAX_UINT32) {
    view.setUint32(fieldAt(view, fullBox, field), ticks);
  }
}

const timescaleOf = (view: DataView, mvhdOrMdhd: Box) => view.getUint32(fieldAt(view, mvhdOrMdhd, MVHD_MDHD_TIMESCALE));

/** A version-0 `mehd` holding the whole movie's length in the movie's timescale. */
function mehd(movieTicks: number): Uint8Array<ArrayBuffer> {
  const box = new Uint8Array(MEHD_SIZE);
  const view = new DataView(box.buffer);
  view.setUint32(0, MEHD_SIZE);
  box.set([...'mehd'].map((char) => char.charCodeAt(0)), 4);
  view.setUint32(8 + FULL_BOX_HEADER_SIZE, movieTicks);
  return box;
}

/** Returns `bytes` with `inserted` placed at `at`, growing the size field of every box in `parents` to match. */
function insertInto(
  bytes: Uint8Array<ArrayBuffer>,
  at: number,
  inserted: Uint8Array<ArrayBuffer>,
  parents: readonly Box[],
): Uint8Array<ArrayBuffer> {
  const grown = new Uint8Array(bytes.byteLength + inserted.byteLength);
  grown.set(bytes.subarray(0, at));
  grown.set(inserted, at);
  grown.set(bytes.subarray(at), at + inserted.byteLength);
  const view = new DataView(grown.buffer);
  for (const parent of parents) {
    view.setUint32(parent.offset, view.getUint32(parent.offset) + inserted.byteLength);
  }
  return grown;
}

/**
 * Returns a copy of an MP4 init segment (`ftyp` + `moov`) with the real durations of its tracks,
 * measured from the samples in `fragments` (`moof` + `mdat`). Each track's `mdhd` gets its length in
 * the track's own timescale and its `tkhd` in the movie's; `mvhd` gets the longest track, and so does
 * a new `mvex/mehd`, where players that follow the spec read a fragmented movie's length.
 * mux.js leaves these "unknown" (`0xffffffff`), which desktop players show as a wrong length.
 * Tracks with no measured samples keep their headers; bytes without a `moov` are returned unchanged.
 */
export function patchDuration(
  initSegment: Uint8Array<ArrayBuffer>,
  fragments: readonly Uint8Array<ArrayBuffer>[],
): Uint8Array<ArrayBuffer> {
  const patched = initSegment.slice();
  const view = new DataView(patched.buffer);
  const moov = boxesIn(view, 0, patched.byteLength).find((box) => box.type === 'moov');
  const mvhd = moov && childOf(view, moov, 'mvhd');
  if (moov === undefined || mvhd === undefined) {
    return patched;
  }
  const measured = trackDurations(fragments);
  const movieTimescale = timescaleOf(view, mvhd);
  let movieTicks: number | undefined;

  for (const trak of childrenOf(view, moov).filter((box) => box.type === 'trak')) {
    const tkhd = childOf(view, trak, 'tkhd');
    const mdia = childOf(view, trak, 'mdia');
    const mdhd = mdia && childOf(view, mdia, 'mdhd');
    const trackTicks = tkhd && measured.get(view.getUint32(fieldAt(view, tkhd, TKHD_TRACK_ID)));
    if (tkhd === undefined || mdhd === undefined || trackTicks === undefined) {
      continue;
    }
    const trackTimescale = timescaleOf(view, mdhd);
    writeDuration(view, mdhd, MVHD_MDHD_DURATION, trackTicks);
    const inMovieTicks = Math.round((trackTicks * movieTimescale) / trackTimescale);
    writeDuration(view, tkhd, TKHD_DURATION, inMovieTicks);
    movieTicks = Math.max(movieTicks ?? 0, inMovieTicks);
  }
  if (movieTicks === undefined) {
    return patched;
  }
  writeDuration(view, mvhd, MVHD_MDHD_DURATION, movieTicks);

  const mvex = childOf(view, moov, 'mvex');
  if (mvex === undefined || movieTicks >= MAX_UINT32 || childOf(view, mvex, 'mehd') !== undefined) {
    return patched;
  }
  // `mehd` goes first in `mvex`. Fragments address their samples relative to their own `moof`, so
  // growing the `moov` moves no offset in them.
  return insertInto(patched, mvex.start, mehd(movieTicks), [moov, mvex]);
}
