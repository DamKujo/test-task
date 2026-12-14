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

/** Downloads the given Photos into `{article}_photos.zip`: all of them or no file at all. */
export function photoZipTask(article: ArticleId, photos: readonly Photo[]): DownloadTask {
  return {
    async run({ signal, reportProgress }) {
      let fetchedCount = 0;
      const outcomes = await Promise.all(
        photos.map(async (photo): Promise<FetchedPhoto | { readonly failedNumber: number }> => {
          try {
            const bytes = await fetchBytes(photo.downloadUrl, signal);
            fetchedCount++;
            reportProgress(fetchedCount / photos.length);
            return { number: photo.number, bytes };
          } catch (error) {
            // An abort ends the whole download; any other failure is collected for the message.
            if (signal.aborted) {
              throw error;
            }
            return { failedNumber: photo.number };
          }
        }),
      );

      const fetched = outcomes.filter((outcome): outcome is FetchedPhoto => 'bytes' in outcome);
      if (fetched.length < outcomes.length) {
        const failedNumbers = outcomes.flatMap((outcome) => ('failedNumber' in outcome ? [outcome.failedNumber] : []));
        throw new PhotosFailedError(failedNumbers);
      }

      const zip = buildPhotoZip(article, fetched);
      return { blob: new Blob([zip], { type: 'application/zip' }), fileName: photoZipFileName(article) };
    },

    errorMessage(error) {
      return error instanceof PhotosFailedError
        ? `Не удалось скачать фото: ${error.photoNumbers.join(', ')}`
        : 'Не удалось скачать фото';
    },
  };
}
