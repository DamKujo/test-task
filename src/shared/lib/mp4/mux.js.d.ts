// mux.js ships no TypeScript types. This declares only what the app uses.
declare module 'mux.js/lib/mp4/transmuxer' {
  export interface TransmuxerOptions {
    /** Combine audio and video into one MP4 instead of emitting a segment per track. */
    remux?: boolean;
  }

  /** One emitted MP4 piece: `type` is `combined` when remuxed audio and video, else the only track's type. */
  export interface TransmuxedSegment {
    readonly type: 'combined' | 'video' | 'audio';
    /** `ftyp` + `moov`: the same for every segment one transmuxer emits. */
    readonly initSegment: Uint8Array<ArrayBuffer>;
    /** `moof` + `mdat` boxes. */
    readonly data: Uint8Array<ArrayBuffer>;
  }

  /** Turns MPEG-TS bytes into fragmented MP4. `push` and `flush` emit their events synchronously. */
  export class Transmuxer {
    constructor(options?: TransmuxerOptions);
    on(event: 'data', listener: (segment: TransmuxedSegment) => void): void;
    on(event: 'done', listener: () => void): void;
    push(bytes: Uint8Array): void;
    flush(): void;
  }
}
