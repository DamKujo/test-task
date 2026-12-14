import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect, type InspectedBox } from 'mux.js/lib/tools/mp4-inspector';
import { transmuxToMp4 } from './transmuxToMp4';

// Recorded MPEG-TS: the start of a real WB segment, cut before a video PES so no frame is partial.
// `with-audio`: Article 1100000000, 1440p/1.ts (H.264 720×720 + AAC 44.1 kHz).
// `without-audio`: Article 12345678, 1440p/1.ts (H.264 810×1080 only).
const recorded = (name: string) => new Uint8Array(readFileSync(join(import.meta.dirname, 'fixtures', `${name}.mpegts`)));

// Any length will do, as the patch writes what it is given: this one is the #EXTINF sum of
// Article 604174866's playlist (4.433 + 2.6 + 2.866 + 1.533).
const DURATION = 11.432;

const findAll = (boxes: readonly InspectedBox[], type: string): InspectedBox[] =>
  boxes.flatMap((box) => [...(box.type === type ? [box] : []), ...findAll(box.boxes ?? [], type)]);

async function inspectMp4(blob: Blob) {
  const boxes = inspect(new Uint8Array(await blob.arrayBuffer()));
  const [mvhd] = findAll(boxes, 'mvhd');
  const tracks = findAll(boxes, 'trak').map((trak) => {
    const children = trak.boxes ?? [];
    const [tkhd] = findAll(children, 'tkhd');
    const [mdhd] = findAll(children, 'mdhd');
    const [hdlr] = findAll(children, 'hdlr');
    return {
      handler: hdlr?.handlerType,
      tkhdDuration: tkhd?.duration,
      mdhd: { timescale: mdhd?.timescale, duration: mdhd?.duration },
    };
  });
  return { mvhd: { timescale: mvhd?.timescale, duration: mvhd?.duration }, tracks, fragments: findAll(boxes, 'moof').length };
}

describe('transmuxToMp4', () => {
  it('writes the duration into mvhd and both tracks of a Video with audio, each in its own timescale', async () => {
    const mp4 = await inspectMp4(transmuxToMp4([recorded('with-audio')], DURATION));

    expect(mp4.mvhd).toEqual({ timescale: 90000, duration: 1_028_880 });
    expect(mp4.tracks).toEqual([
      // tkhd counts in the movie's timescale (mvhd), mdhd in the track's own.
      { handler: 'vide', tkhdDuration: 1_028_880, mdhd: { timescale: 90000, duration: 1_028_880 } },
      { handler: 'soun', tkhdDuration: 1_028_880, mdhd: { timescale: 44100, duration: 504_151 } },
    ]);
    expect(mp4.fragments).toBeGreaterThan(0);
  });

  it('writes the duration into mvhd and the only track of a Video without audio', async () => {
    const mp4 = await inspectMp4(transmuxToMp4([recorded('without-audio')], DURATION));

    expect(mp4.mvhd).toEqual({ timescale: 90000, duration: 1_028_880 });
    expect(mp4.tracks).toEqual([
      { handler: 'vide', tkhdDuration: 1_028_880, mdhd: { timescale: 90000, duration: 1_028_880 } },
    ]);
    expect(mp4.fragments).toBeGreaterThan(0);
  });
});
