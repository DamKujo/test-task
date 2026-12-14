import type { ArticleId } from '@/shared/lib/article';

export interface Photo {
  /** WB's 1-based Photo number. */
  readonly number: number;
  readonly thumbnailUrl: string;
}

export interface Product {
  readonly article: ArticleId;
  readonly name: string;
  readonly photos: readonly Photo[];
  /** Photo numbers that also come in the `hq` size; the others only go up to `big`. */
  readonly hqPhotoNumbers: readonly number[];
  readonly hasVideo: boolean;
}
