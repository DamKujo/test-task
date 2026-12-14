import type { ArticleId } from '@/shared/lib/article';

export interface Photo {
  /** WB's 1-based Photo number. */
  readonly number: number;
  readonly thumbnailUrl: string;
  /** The full-size Photo for the ZIP: `hq` when WB has it, otherwise `big`. */
  readonly downloadUrl: string;
}

export interface Product {
  readonly article: ArticleId;
  readonly name: string;
  readonly photos: readonly Photo[];
  readonly hasVideo: boolean;
}
