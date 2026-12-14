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

/** Video playlist folders; the folder name is not the real resolution. */
export type VideoQuality = '1440p' | '1080p' | '720p';

/** The vol of an Article in the Video layout; it also picks the Video host. */
export function videoVol(article: ArticleId): number {
  return article % 144;
}

function videoPart(article: ArticleId): number {
  return Math.floor(article / 1e4);
}

/** The HLS media playlist of a Video; its segments are relative to it. */
export function videoPlaylistUrl(videoHost: string, article: ArticleId, quality: VideoQuality): string {
  return `https://${videoHost}/vol${videoVol(article)}/part${videoPart(article)}/${article}/hls/${quality}/index.m3u8`;
}
