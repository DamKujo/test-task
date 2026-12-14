import { photoDownloadSize } from './photoDownloadSize';

describe('photoDownloadSize', () => {
  // 604174866 has `hq` for every Photo except 16 and 17 (docs/research/wb-media-download.md, Q2).
  const hqPhotoNumbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 19, 20];

  it.each([1, 15, 18, 20])('downloads Photo %i as hq when it has an hq size', (photoNumber) => {
    expect(photoDownloadSize(photoNumber, hqPhotoNumbers)).toBe('hq');
  });

  it.each([16, 17])('downloads Photo %i as big when it has no hq size', (photoNumber) => {
    expect(photoDownloadSize(photoNumber, hqPhotoNumbers)).toBe('big');
  });

  it('downloads every Photo as big for an old Product without hq sizes', () => {
    expect(photoDownloadSize(1, [])).toBe('big');
  });
});
