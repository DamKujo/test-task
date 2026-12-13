import { isRecord } from './isRecord';

/** The Product data the app reads from `card.json`, in domain terms. */
export interface ProductCard {
  readonly name: string;
  readonly photoCount: number;
  readonly hasVideo: boolean;
  /** WB Photo numbers that have an `hq` size. */
  readonly hqPhotoNumbers: readonly number[];
}

function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number');
}

/**
 * Maps `card.json`. A missing `media` or `photo_count` means 0 Photos; `has_video` is missing
 * (not `false`) when there is no Video; old Products have no `best_qualities_photos`.
 */
export function mapCard(card: unknown): ProductCard {
  if (!isRecord(card) || typeof card['imt_name'] !== 'string') {
    throw new Error('card.json: imt_name is missing');
  }

  const media = isRecord(card['media']) ? card['media'] : {};
  const photoCount = media['photo_count'] ?? 0;
  const hqPhotoNumbers = media['best_qualities_photos'] ?? [];
  if (typeof photoCount !== 'number' || !Number.isInteger(photoCount) || photoCount < 0) {
    throw new Error('card.json: media.photo_count is invalid');
  }
  if (!isNumberList(hqPhotoNumbers)) {
    throw new Error('card.json: media.best_qualities_photos is invalid');
  }

  return {
    name: card['imt_name'],
    photoCount,
    hasVideo: media['has_video'] === true,
    hqPhotoNumbers,
  };
}
