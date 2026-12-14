import type { Photo } from '@/entities/product';
import { fetchBytes } from '@/shared/api';
import type { ArticleId } from '@/shared/lib/article';
import type { DownloadTask } from '@/shared/lib/download';
import { buildPhotoZip, photoZipFileName, type FetchedPhoto } from './photoZip';

/** Some Photos still failed after their retries, so no ZIP was made. */
export class PhotosFailedError extends Error {
  constructor(readonly photoNumbers: readonly number[]) {
    super(`Photos ${photoNumbers.join(', ')} failed to download`);
    this.name = 'PhotosFailedError';
  }
}

/**
 * Downloads the given Photos into `{article}_photos.zip`: all of them or no file at all. The first
 * Photo that fails all its retries aborts the others still in flight.
 */
export function photoZipTask(article: ArticleId, photos: readonly Photo[]): DownloadTask {
  return {
    async run({ signal, reportProgress }) {
      // Aborted by the caller's signal (cancel) or by the first Photo that fails for good.
      const photosController = new AbortController();
      const abortPhotos = () => photosController.abort(signal.reason);
      signal.addEventListener('abort', abortPhotos, { once: true });

      const failedNumbers: number[] = [];
      let fetchedCount = 0;
      try {
        const fetched = await Promise.all(
          photos.map(async (photo): Promise<FetchedPhoto | null> => {
            try {
              const bytes = await fetchBytes(photo.downloadUrl, photosController.signal);
              fetchedCount++;
              reportProgress(fetchedCount / photos.length);
              return { number: photo.number, bytes };
            } catch (error) {
              if (signal.aborted) {
                throw error;
              }
              // Aborted because another Photo failed: that Photo is the one to name.
              if (!photosController.signal.aborted) {
                failedNumbers.push(photo.number);
                photosController.abort();
              }
              return null;
            }
          }),
        );

        if (failedNumbers.length > 0) {
          throw new PhotosFailedError(failedNumbers);
        }
        const zip = buildPhotoZip(
          article,
          fetched.filter((photo) => photo !== null),
        );
        return { blob: new Blob([zip], { type: 'application/zip' }), fileName: photoZipFileName(article) };
      } finally {
        signal.removeEventListener('abort', abortPhotos);
      }
    },

    errorMessage(error) {
      return error instanceof PhotosFailedError
        ? `Не удалось скачать фото: ${error.photoNumbers.join(', ')}`
        : 'Не удалось скачать фото';
    },
  };
}
