import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect, type InspectedBox } from 'mux.js/lib/tools/mp4-inspector';
import { patchDuration } from './patchDuration';
import { transmuxToMp4 } from './transmuxToMp4';

const fixture = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, 'fixtures', name)));

// Recorded MPEG-TS, each the start of a real segment, cut before a video PES so no frame is partial.
// `with-audio`: H.264 720×720 + AAC 44.1 kHz. `without-audio`: H.264 810×1080 only.
const WITH_AUDIO = 'with-audio.mpegts';
const WITHOUT_AUDIO = 'without-audio.mpegts';

const findAll = (boxes: readonly InspectedBox[], type: string): InspectedBox[] =>
  boxes.flatMap((box) => [...(box.type === type ? [box] : []), ...findAll(box.boxes ?? [], type)]);

/** `mehd`'s `fragment_duration`, read from its raw payload: the inspector doesn't parse `mehd`. */
function mehdDuration(boxes: readonly InspectedBox[]): number | undefined {
  const [mehd] = findAll(boxes, 'mehd');
  if (mehd?.data === undefined) {
    return undefined;
  }
  const view = new DataView(mehd.data.buffer, mehd.data.byteOffset, mehd.data.byteLength);
  expect(view.getUint8(0)).toBe(0); // version 0: a 32-bit duration
  return view.getUint32(4);
}

function headers(bytes: Uint8Array) {
  const boxes = inspect(bytes);
  const [mvhd] = findAll(boxes, 'mvhd');
  const [mvex] = findAll(boxes, 'mvex');
  return {
    mvhd: { timescale: mvhd?.timescale, duration: mvhd?.duration },
    mehd: mehdDuration(boxes),
    mehdIsFirstInMvex: mvex?.boxes?.[0]?.type === 'mehd',
    tracks: findAll(boxes, 'trak').map((trak) => {
      const children = trak.boxes ?? [];
      const [tkhd] = findAll(children, 'tkhd');
      const [mdhd] = findAll(children, 'mdhd');
      const [hdlr] = findAll(children, 'hdlr');
      return {
        handler: hdlr?.handlerType,
        tkhdDuration: tkhd?.duration,
        mdhd: { timescale: mdhd?.timescale, duration: mdhd?.duration },
      };
    }),
  };
}

/**
 * Each track's length straight from the fragments, as the inspector parses them: where its last
 * sample ends, in the track's timescale. Keyed by handler type.
 */
function sampleEnds(bytes: Uint8Array) {
  const boxes = inspect(bytes);
  const handlers = new Map(
    findAll(boxes, 'trak').map((trak) => [
      findAll(trak.boxes ?? [], 'tkhd')[0]?.trackId,
      findAll(trak.boxes ?? [], 'hdlr')[0]?.handlerType,
    ]),
  );
  return Object.fromEntries(
    findAll(boxes, 'traf').map((traf) => {
      const children = traf.boxes ?? [];
      const [tfhd] = findAll(children, 'tfhd');
      const [tfdt] = findAll(children, 'tfdt');
      const [trun] = findAll(children, 'trun');
      const sampleTotal = (trun?.samples ?? []).reduce((total, sample) => total + sample.duration, 0);
      return [handlers.get(tfhd?.trackId), (tfdt?.baseMediaDecodeTime ?? 0) + sampleTotal];
    }),
  );
}

const mp4Bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const toMovieTicks = (ticks: number, timescale: number) => Math.round((ticks * 90000) / timescale);

describe('transmuxToMp4', () => {
  it('writes each track the length of its own samples, and the movie the longest', async () => {
    const mp4 = await mp4Bytes(transmuxToMp4([fixture(WITH_AUDIO)]));
    const ends = sampleEnds(mp4);
    const video = ends['vide'] ?? 0;
    const audio = ends['soun'] ?? 0;
    // The two tracks differ, so the test can tell which one the movie takes.
    expect(toMovieTicks(audio, 44100)).not.toBe(video);
    const longest = Math.max(video, toMovieTicks(audio, 44100));

    expect(headers(mp4)).toEqual({
      mvhd: { timescale: 90000, duration: longest },
      mehd: longest,
      mehdIsFirstInMvex: true,
      tracks: [
        // tkhd counts in the movie's timescale (mvhd), mdhd in the track's own.
        { handler: 'vide', tkhdDuration: video, mdhd: { timescale: 90000, duration: video } },
        { handler: 'soun', tkhdDuration: toMovieTicks(audio, 44100), mdhd: { timescale: 44100, duration: audio } },
      ],
    });
  });

  it('writes the length of a single-track stream', async () => {
    const mp4 = await mp4Bytes(transmuxToMp4([fixture(WITHOUT_AUDIO)]));
    const video = sampleEnds(mp4)['vide'] ?? 0;
    expect(video).toBeGreaterThan(0);

    expect(headers(mp4)).toEqual({
      mvhd: { timescale: 90000, duration: video },
      mehd: video,
      mehdIsFirstInMvex: true,
      tracks: [{ handler: 'vide', tkhdDuration: video, mdhd: { timescale: 90000, duration: video } }],
    });
  });

  it('keeps every fragment readable after growing the moov', async () => {
    const mp4 = await mp4Bytes(transmuxToMp4([fixture(WITH_AUDIO)]));
    const boxes = inspect(mp4);

    expect(boxes.map((box) => box.type)).toEqual(['ftyp', 'moov', 'moof', 'mdat', 'moof', 'mdat']);
    // Each trun points just past its own moof's header into the mdat that follows.
    boxes.forEach((box, index) => {
      if (box.type === 'moof') {
        const [trun] = findAll(box.boxes ?? [], 'trun');
        expect(trun?.dataOffset).toBe(box.size + 8);
        expect(boxes[index + 1]?.type).toBe('mdat');
      }
    });
  });
});

describe('patchDuration', () => {
  // A recorded 11.6 s mux.js MP4 (H.264 + AAC) with its mdat payloads cut out and its header
  // durations set back to "unknown", as mux.js writes them: only the boxes that hold timing.
  const recorded = fixture('boxes-only.mp4');
  const moovEnd = inspect(recorded)
    .slice(0, 2)
    .reduce((total, box) => total + box.size, 0);
  const initSegment = recorded.slice(0, moovEnd);
  const fragments = [recorded.slice(moovEnd)];

  it('measures the recorded file at 11.61 s, the length of its audio track', () => {
    const patched = headers(patchDuration(initSegment, fragments));

    expect(headers(initSegment).mvhd.duration).toBe(0xffffffff);
    expect((patched.mvhd.duration ?? 0) / 90000).toBeCloseTo(11.61, 2);
    expect(patched).toEqual({
      mvhd: { timescale: 90000, duration: 1_044_898 },
      mehd: 1_044_898,
      mehdIsFirstInMvex: true,
      tracks: [
        // 347 frames: 11.499 s.
        { handler: 'vide', tkhdDuration: 1_034_910, mdhd: { timescale: 90000, duration: 1_034_910 } },
        // 500 AAC frames of 1024 samples: 11.610 s.
        { handler: 'soun', tkhdDuration: 1_044_898, mdhd: { timescale: 44100, duration: 512_000 } },
      ],
    });
  });

  it('grows moov and mvex by exactly the 16-byte mehd', () => {
    const [, moovBefore] = inspect(initSegment);
    const [, moovAfter] = inspect(patchDuration(initSegment, fragments));

    expect(moovAfter?.size).toBe((moovBefore?.size ?? 0) + 16);
    expect(findAll(moovAfter?.boxes ?? [], 'mvex')[0]?.size).toBe((findAll(moovBefore?.boxes ?? [], 'mvex')[0]?.size ?? 0) + 16);
  });

  it('leaves the headers alone when the fragments hold no samples', () => {
    expect(patchDuration(initSegment, [])).toEqual(initSegment);
  });
});
