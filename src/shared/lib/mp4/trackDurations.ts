import { boxesIn, childOf, childrenOf, FULL_BOX_HEADER_SIZE, readVersionedUint } from './boxes';

/** `tfdt`: `baseMediaDecodeTime` comes first, 32 bits in version 0 and 64 in version 1. */
const TFDT_BASE_MEDIA_DECODE_TIME = { v0: 0, v1: 0 };

/** `trun` flags: which optional fields are present. */
const TRUN_DATA_OFFSET_PRESENT = 0x000001;
const TRUN_FIRST_SAMPLE_FLAGS_PRESENT = 0x000004;
const TRUN_SAMPLE_DURATION_PRESENT = 0x000100;
/** Per-sample fields, 4 bytes each: duration, size, flags, composition time offset. */
const TRUN_SAMPLE_FIELD_FLAGS = [0x000100, 0x000200, 0x000400, 0x000800];

/** Sums a `trun`'s sample durations, or returns `undefined` if its samples carry none. */
function sumSampleDurations(view: DataView, trunStart: number): number | undefined {
  const flags = view.getUint32(trunStart) & 0xffffff;
  if ((flags & TRUN_SAMPLE_DURATION_PRESENT) === 0) {
    return undefined;
  }
  const sampleCount = view.getUint32(trunStart + FULL_BOX_HEADER_SIZE);
  let offset = trunStart + FULL_BOX_HEADER_SIZE + 4;
  offset += (flags & TRUN_DATA_OFFSET_PRESENT) !== 0 ? 4 : 0;
  offset += (flags & TRUN_FIRST_SAMPLE_FLAGS_PRESENT) !== 0 ? 4 : 0;
  const sampleSize = TRUN_SAMPLE_FIELD_FLAGS.filter((field) => (flags & field) !== 0).length * 4;

  let total = 0;
  for (let sample = 0; sample < sampleCount; sample++) {
    // Duration is the first per-sample field when present.
    total += view.getUint32(offset + sample * sampleSize);
  }
  return total;
}

/**
 * Measures each track in `moof` + `mdat` fragments: the decode time where its last sample ends,
 * `tfdt` plus the `trun` sample durations, in the track's own timescale. Keyed by track ID.
 * A track whose samples carry no duration is left out.
 */
export function trackDurations(fragments: readonly Uint8Array<ArrayBuffer>[]): Map<number, number> {
  const durations = new Map<number, number>();
  const unmeasurable = new Set<number>();

  for (const fragment of fragments) {
    const view = new DataView(fragment.buffer, fragment.byteOffset, fragment.byteLength);
    for (const moof of boxesIn(view, 0, fragment.byteLength).filter((box) => box.type === 'moof')) {
      for (const traf of childrenOf(view, moof).filter((box) => box.type === 'traf')) {
        const tfhd = childOf(view, traf, 'tfhd');
        if (tfhd === undefined) {
          continue;
        }
        const trackId = view.getUint32(tfhd.start + FULL_BOX_HEADER_SIZE);
        const tfdt = childOf(view, traf, 'tfdt');
        let end = tfdt === undefined ? 0 : readVersionedUint(view, tfdt, TFDT_BASE_MEDIA_DECODE_TIME);
        for (const trun of childrenOf(view, traf).filter((box) => box.type === 'trun')) {
          const sum = sumSampleDurations(view, trun.start);
          if (sum === undefined) {
            unmeasurable.add(trackId);
          } else {
            end += sum;
          }
        }
        durations.set(trackId, Math.max(durations.get(trackId) ?? 0, end));
      }
    }
  }
  for (const trackId of unmeasurable) {
    durations.delete(trackId);
  }
  return durations;
}
