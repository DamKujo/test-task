import type { ArticleId } from '@/shared/lib/article';
import { mapCard, type ProductData } from './card';
import { UPSTREAMS_URL, parseUpstreams, type Upstreams } from './upstreams';
import { cardUrl } from './urls';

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

const MEDIA_RETRIES = 2;

/**
 * The bytes of a Photo or Video segment. A failed request is retried twice; an aborted one
 * is not retried.
 */
export async function fetchMedia(url: string, signal: AbortSignal): Promise<Uint8Array> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await get(url, signal);
      if (!response.ok) {
        throw unexpectedStatus(response);
      }
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      if (signal.aborted || attempt >= MEDIA_RETRIES) {
        throw error;
      }
    }
  }
}
