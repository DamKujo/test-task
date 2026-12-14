// mux.js ships no TypeScript types. This declares only what the app and its tests use.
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

declare module 'mux.js/lib/tools/mp4-inspector' {
  /** One parsed box. Only the fields the tests read are declared; which are set depends on `type`. */
  export interface InspectedBox {
    readonly type: string;
    /** The whole box in bytes, header included. */
    readonly size: number;
    readonly boxes?: readonly InspectedBox[];
    /** `mvhd`, `mdhd`. */
    readonly timescale?: number;
    /** `mvhd`, `tkhd`, `mdhd`: the low 32 bits for version 1 boxes. */
    readonly duration?: number;
    /** `tkhd`, `tfhd`. */
    readonly trackId?: number;
    /** `hdlr`: `vide` or `soun`. */
    readonly handlerType?: string;
    /** `tfdt`. */
    readonly baseMediaDecodeTime?: number;
    /** `trun`. */
    readonly samples?: readonly { readonly duration: number }[];
    /** `trun`. */
    readonly dataOffset?: number;
    /** A box the inspector doesn't know, such as `mehd`: its payload after the size and type. */
    readonly data?: Uint8Array;
  }

  /** Parses MP4 bytes into a box tree. */
  export function inspect(bytes: Uint8Array): InspectedBox[];
}
