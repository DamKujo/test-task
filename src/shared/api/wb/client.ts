import type { ArticleId } from '@/shared/lib/article';
import { withRetries } from '@/shared/lib/retry';
import { mapCard, type ProductData } from './card';
import { parsePlaylist, VideoUnavailableError, type VideoPlaylist } from './playlist';
import { UPSTREAMS_URL, parseUpstreams, type Upstreams } from './upstreams';
import { cardUrl, videoPlaylistUrl, type VideoQuality } from './urls';

/** Tried in this order; the first playlist that answers 200 is used. */
const VIDEO_QUALITIES: readonly VideoQuality[] = ['1440p', '1080p', '720p'];

/** No Product has this Article: no photo host serves it, or `card.json` answered 404. */
export class ProductNotFoundError extends Error {
  constructor(readonly article: ArticleId) {
    super(`Product ${article} not found`);
    this.name = 'ProductNotFoundError';
  }
}

/** A plain `fetch(url)`: no credentials and no custom headers, so there is no CORS preflight. */
function get(url: string, signal: AbortSignal | undefined): Promise<Response> {
  return fetch(url, signal ? { signal } : undefined);
}

function unexpectedStatus(response: Response): Error {
  return new Error(`${response.url || 'WB CDN'} answered ${response.status}`);
}

export async function fetchUpstreams(signal?: AbortSignal): Promise<Upstreams> {
  const response = await get(UPSTREAMS_URL, signal);
  if (!response.ok) {
    throw unexpectedStatus(response);
  }
  return parseUpstreams(await response.json());
}

export async function fetchProductData(
  photoHost: string,
  article: ArticleId,
  signal?: AbortSignal,
): Promise<ProductData> {
  const response = await get(cardUrl(photoHost, article), signal);
  if (response.status === 404) {
    throw new ProductNotFoundError(article);
  }
  if (!response.ok) {
    throw unexpectedStatus(response);
  }
  return mapCard(await response.json());
}

/**
 * The Video's playlist in the best quality that answers 200. Only a 404 means "no playlist in this
 * quality" and moves on to the next one. Anything else (a network error, a 5xx) may be transient,
 * so it is retried like a segment, and fails the download if it keeps failing.
 */
export async function fetchVideoPlaylist(
  videoHost: string,
  article: ArticleId,
  signal: AbortSignal,
): Promise<VideoPlaylist> {
  for (const quality of VIDEO_QUALITIES) {
    const url = videoPlaylistUrl(videoHost, article, quality);
    const text = await withRetries(async () => {
      const response = await get(url, signal);
      if (response.status === 404) {
        return null;
      }
      if (response.status !== 200) {
        throw unexpectedStatus(response);
      }
      return response.text();
    }, signal);
    if (text !== null) {
      // Outside the retries: an unsupported playlist stays unsupported.
      return parsePlaylist(text, url);
    }
  }
  throw new VideoUnavailableError(`no playlist of ${article} was found`);
}

/**
 * The bytes of a Photo or Video segment. A failed request is retried twice, after a short
 * backoff; an aborted one is not retried.
 */
export function fetchBytes(url: string, signal: AbortSignal): Promise<Uint8Array> {
  return withRetries(async () => {
    const response = await get(url, signal);
    if (!response.ok) {
      throw unexpectedStatus(response);
    }
    return new Uint8Array(await response.arrayBuffer());
  }, signal);
}
