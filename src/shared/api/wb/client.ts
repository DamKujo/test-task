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

/** The Video's playlist in the best quality that answers 200. */
export async function fetchVideoPlaylist(
  videoHost: string,
  article: ArticleId,
  signal?: AbortSignal,
): Promise<VideoPlaylist> {
  for (const quality of VIDEO_QUALITIES) {
    const url = videoPlaylistUrl(videoHost, article, quality);
    const response = await get(url, signal);
    if (response.status === 200) {
      return parsePlaylist(await response.text(), url);
    }
  }
  throw new VideoUnavailableError(`no playlist of ${article} answered 200`);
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
