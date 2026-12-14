/** The Product has no Video the app can download: no playlist answered, or it is in an unsupported format. */
export class VideoUnavailableError extends Error {
  constructor(reason: string) {
    super(`Video unavailable: ${reason}`);
    this.name = 'VideoUnavailableError';
  }
}

export interface VideoSegment {
  /** Absolute URL of the MPEG-TS segment. */
  readonly url: string;
  /** Seconds, from `#EXTINF`. */
  readonly duration: number;
}

export interface VideoPlaylist {
  readonly segments: readonly VideoSegment[];
}

/**
 * Parses an HLS media playlist. Only whole, continuous, unencrypted MPEG-TS segments are supported,
 * so `#EXT-X-KEY` (encryption), `#EXT-X-MAP` (fMP4/CMAF segments), `#EXT-X-BYTERANGE` (byte ranges
 * of one file) and `#EXT-X-DISCONTINUITY` (restarting timestamps) are rejected rather than turned
 * into a broken MP4. Segment URIs are resolved against `playlistUrl`.
 */
export function parsePlaylist(text: string, playlistUrl: string): VideoPlaylist {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');

  if (lines[0] !== '#EXTM3U') {
    throw new VideoUnavailableError('not an HLS playlist');
  }

  const segments: VideoSegment[] = [];
  let duration: number | undefined;
  for (const line of lines.slice(1)) {
    if (line.startsWith('#EXT-X-KEY')) {
      throw new VideoUnavailableError('the playlist is encrypted');
    }
    if (line.startsWith('#EXT-X-MAP')) {
      throw new VideoUnavailableError('the playlist has fMP4 segments');
    }
    if (line.startsWith('#EXT-X-BYTERANGE')) {
      // Segments would be byte ranges of one file, and the app sends no `Range` header.
      throw new VideoUnavailableError('the playlist has byte-range segments');
    }
    // Exact match: `#EXT-X-DISCONTINUITY-SEQUENCE` alone is harmless.
    if (line === '#EXT-X-DISCONTINUITY') {
      // One transmuxer can't join segments whose timestamps restart.
      throw new VideoUnavailableError('the playlist has a discontinuity');
    }
    if (line.startsWith('#EXTINF:')) {
      // `#EXTINF:<duration>[,<title>]`
      duration = Number.parseFloat(line.slice('#EXTINF:'.length));
    } else if (!line.startsWith('#')) {
      if (duration === undefined || !Number.isFinite(duration)) {
        throw new VideoUnavailableError(`segment ${line} has no valid #EXTINF`);
      }
      segments.push({ url: new URL(line, playlistUrl).href, duration });
      duration = undefined;
    }
  }

  if (segments.length === 0) {
    throw new VideoUnavailableError('the playlist has no segments');
  }
  return { segments };
}
