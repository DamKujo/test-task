import { unzipSync } from 'fflate';
import type { ArticleId } from '@/shared/lib/article';
import { buildPhotoZip, photoZipFileName } from './photoZip';

const article = 604174866 as ArticleId;

describe('Photo ZIP', () => {
  it('is named after the Article', () => {
    expect(photoZipFileName(article)).toBe('604174866_photos.zip');
  });

  it("names each Photo by WB's original number, keeping gaps", () => {
    const zip = buildPhotoZip(article, [
      { number: 1, bytes: new Uint8Array([1]) },
      { number: 7, bytes: new Uint8Array([7, 7]) },
    ]);

    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(['604174866_1.webp', '604174866_7.webp']);
    expect(files['604174866_7.webp']).toEqual(new Uint8Array([7, 7]));
  });
});
