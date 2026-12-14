import type { PhotoSize } from '@/shared/api';

/** The size a Photo is downloaded in: `hq` when WB has it for that Photo, otherwise `big`. */
export function photoDownloadSize(photoNumber: number, hqPhotoNumbers: readonly number[]): PhotoSize {
  return hqPhotoNumbers.includes(photoNumber) ? 'hq' : 'big';
}
