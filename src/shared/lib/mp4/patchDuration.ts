const BOX_HEADER_SIZE = 8;
/** `version` (1 byte) and `flags` (3 bytes) that open every full box. */
const FULL_BOX_HEADER_SIZE = 4;
const MAX_UINT32 = 0xffffffff;

interface Box {
  readonly type: string;
  /** Offset of the payload: right after the size and type. */
  readonly start: number;
  readonly end: number;
}

/** Lists the boxes in `bytes[from, to)`. Stops at the first box whose size doesn't fit. */
function boxesIn(view: DataView, from: number, to: number): Box[] {
  const boxes: Box[] = [];
  let offset = from;
  while (offset + BOX_HEADER_SIZE <= to) {
    const size32 = view.getUint32(offset);
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    let start = offset + BOX_HEADER_SIZE;
    let size: number;
    if (size32 === 0) {
      // The box runs to the end of its parent.
      size = to - offset;
    } else if (size32 === 1) {
      // A 64-bit `largesize` follows the type.
      if (start + 8 > to) {
        break;
      }
      size = Number(view.getBigUint64(start));
      start += 8;
    } else {
      size = size32;
    }
    if (size < start - offset || offset + size > to) {
      break;
    }
    boxes.push({ type, start, end: offset + size });
    offset += size;
  }
  return boxes;
}

const childrenOf = (view: DataView, box: Box) => boxesIn(view, box.start, box.end);

/**
 * Writes `ticks` into the duration field of a full box, which sits `v0DurationOffset` bytes after
 * the version and flags in a version-0 box and `v1DurationOffset` in a version-1 box. A version-0
 * field has 32 bits, so a duration too long for it is left as is.
 */
function writeDuration(
  view: DataView,
  box: Box,
  v0DurationOffset: number,
  v1DurationOffset: number,
  ticks: number,
): void {
  if (view.getUint8(box.start) === 1) {
    view.setBigUint64(box.start + FULL_BOX_HEADER_SIZE + v1DurationOffset, BigInt(ticks));
  } else if (ticks < MAX_UINT32) {
    view.setUint32(box.start + FULL_BOX_HEADER_SIZE + v0DurationOffset, ticks);
  }
}

/** `mvhd` and `mdhd` share their layout up to the duration: times, then the timescale, then the duration. */
const timescaleOf = (view: DataView, box: Box) =>
  view.getUint32(box.start + FULL_BOX_HEADER_SIZE + (view.getUint8(box.start) === 1 ? 16 : 8));

const toTicks = (seconds: number, timescale: number) => Math.round(seconds * timescale);

/**
 * Returns a copy of an MP4 init segment (`ftyp` + `moov`) with its duration set to `seconds`:
 * in `mvhd` and every track's `tkhd` in the movie's timescale, and in every track's `mdhd` in that
 * track's own timescale. mux.js leaves these "unknown" (`0xffffffff`), which desktop players that
 * trust the headers show as a wrong length. Bytes it can't parse as a `moov` are returned unchanged.
 */
export function patchDuration(initSegment: Uint8Array<ArrayBuffer>, seconds: number): Uint8Array<ArrayBuffer> {
  const patched = initSegment.slice();
  const view = new DataView(patched.buffer);

  for (const moov of boxesIn(view, 0, patched.byteLength).filter((box) => box.type === 'moov')) {
    const moovChildren = childrenOf(view, moov);
    const mvhd = moovChildren.find((box) => box.type === 'mvhd');
    if (mvhd === undefined) {
      continue;
    }
    const movieTicks = toTicks(seconds, timescaleOf(view, mvhd));
    // Version 0: creation (4), modification (4), timescale (4), duration. Version 1: 8, 8, 4, duration.
    writeDuration(view, mvhd, 12, 20, movieTicks);

    for (const trak of moovChildren.filter((box) => box.type === 'trak')) {
      const trakChildren = childrenOf(view, trak);
      for (const tkhd of trakChildren.filter((box) => box.type === 'tkhd')) {
        // Version 0: creation (4), modification (4), track ID (4), reserved (4), duration. Version 1: 8, 8, 4, 4.
        writeDuration(view, tkhd, 16, 24, movieTicks);
      }
      for (const mdia of trakChildren.filter((box) => box.type === 'mdia')) {
        for (const mdhd of childrenOf(view, mdia).filter((box) => box.type === 'mdhd')) {
          writeDuration(view, mdhd, 12, 20, toTicks(seconds, timescaleOf(view, mdhd)));
        }
      }
    }
  }
  return patched;
}
