import { zipSync, type Zippable } from 'fflate';
import type { ArticleId } from '@/shared/lib/article';

export interface FetchedPhoto {
  /** WB's 1-based Photo number. */
  readonly number: number;
  readonly bytes: Uint8Array;
}

export function photoZipFileName(article: ArticleId): string {
  return `${article}_photos.zip`;
}

/** Stores the Photos uncompressed (WebP is already compressed) as `{article}_{number}.webp`. */
export function buildPhotoZip(article: ArticleId, photos: readonly FetchedPhoto[]): Uint8Array<ArrayBuffer> {
  const files: Zippable = {};
  for (const photo of photos) {
    files[`${article}_${photo.number}.webp`] = photo.bytes;
  }
  // fflate types its output loosely; zipSync always allocates a plain (not shared) ArrayBuffer.
  return zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>;
}
