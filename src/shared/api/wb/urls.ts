import type { ArticleId } from '@/shared/lib/article';
import { photoVol } from './upstreams';

/** Photo sizes on the basket CDN. Only WebP exists. */
export type PhotoSize = 'c246x328' | 'big' | 'hq';

function productBaseUrl(photoHost: string, article: ArticleId): string {
  return `https://${photoHost}/vol${photoVol(article)}/part${Math.floor(article / 1e3)}/${article}`;
}

export function cardUrl(photoHost: string, article: ArticleId): string {
  return `${productBaseUrl(photoHost, article)}/info/ru/card.json`;
}

/** `photoNumber` is WB's 1-based Photo number. */
export function photoUrl(photoHost: string, article: ArticleId, size: PhotoSize, photoNumber: number): string {
  return `${productBaseUrl(photoHost, article)}/images/${size}/${photoNumber}.webp`;
}
