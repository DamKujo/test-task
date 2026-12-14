const BOX_HEADER_SIZE = 8;
/** `version` (1 byte) and `flags` (3 bytes) that open every full box. */
export const FULL_BOX_HEADER_SIZE = 4;

export interface Box {
  readonly type: string;
  /** Offset of the box's first byte: its size field. */
  readonly offset: number;
  /** Offset of the payload: right after the size and type. */
  readonly start: number;
  readonly end: number;
}

/**
 * Lists the boxes in `bytes[from, to)`. Stops at the first box whose size doesn't fit, and at a
 * 64-bit or "to the end" size, which mux.js never writes.
 */
export function boxesIn(view: DataView, from: number, to: number): Box[] {
  const boxes: Box[] = [];
  let offset = from;
  while (offset + BOX_HEADER_SIZE <= to) {
    const size = view.getUint32(offset);
    if (size < BOX_HEADER_SIZE || offset + size > to) {
      break;
    }
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    boxes.push({ type, offset, start: offset + BOX_HEADER_SIZE, end: offset + size });
    offset += size;
  }
  return boxes;
}

export const childrenOf = (view: DataView, box: Box) => boxesIn(view, box.start, box.end);

export const childOf = (view: DataView, box: Box, type: string) =>
  childrenOf(view, box).find((child) => child.type === type);

export const isVersion1 = (view: DataView, fullBox: Box) => view.getUint8(fullBox.start) === 1;

/** A field's offset after a full box's version and flags, which differs between version 0 and 1. */
export interface FieldOffset {
  readonly v0: number;
  readonly v1: number;
}

/** The absolute offset of `field` in `fullBox`. */
export const fieldAt = (view: DataView, fullBox: Box, field: FieldOffset) =>
  fullBox.start + FULL_BOX_HEADER_SIZE + (isVersion1(view, fullBox) ? field.v1 : field.v0);

/** Reads a field that has 32 bits in a version-0 box and 64 bits in a version-1 box. */
export const readVersionedUint = (view: DataView, fullBox: Box, field: FieldOffset) =>
  isVersion1(view, fullBox)
    ? Number(view.getBigUint64(fieldAt(view, fullBox, field)))
    : view.getUint32(fieldAt(view, fullBox, field));
