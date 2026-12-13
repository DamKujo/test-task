import type { ArticleId } from '@/shared/lib/article';

/** Photo sizes on the basket CDN. Only WebP exists. */
export type PhotoSize = 'c246x328' | 'big' | 'hq';

/** The vol of an Article in the photo basket layout; it also picks the host. */
export function photoVol(article: ArticleId): number {
  return Math.floor(article / 1e5);
}

function photoPart(article: ArticleId): number {
  return Math.floor(article / 1e3);
}

function productBaseUrl(photoHost: string, article: ArticleId): string {
  return `https://${photoHost}/vol${photoVol(article)}/part${photoPart(article)}/${article}`;
}

export function cardUrl(photoHost: string, article: ArticleId): string {
  return `${productBaseUrl(photoHost, article)}/info/ru/card.json`;
}

/** `photoNumber` is WB's 1-based Photo number. */
export function photoUrl(photoHost: string, article: ArticleId, size: PhotoSize, photoNumber: number): string {
  return `${productBaseUrl(photoHost, article)}/images/${size}/${photoNumber}.webp`;
}
