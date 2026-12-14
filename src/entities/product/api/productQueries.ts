import { queryOptions } from '@tanstack/react-query';
import { fetchProductData, fetchUpstreams, findPhotoHost, photoUrl, ProductNotFoundError } from '@/shared/api';
import type { ArticleId } from '@/shared/lib/article';
import { photoDownloadSize } from '../model/photoDownloadSize';
import type { Product } from '../model/product';

const PRODUCT_STALE_TIME = 5 * 60_000;

/** The CDN host table: fetched once and kept for the whole session. */
export const upstreamsQuery = queryOptions({
  queryKey: ['wb-upstreams'],
  queryFn: ({ signal }) => fetchUpstreams(signal),
  staleTime: Infinity,
  gcTime: Infinity,
});

/** A Product by Article, fresh for 5 minutes. */
export function productQuery(article: ArticleId) {
  return queryOptions({
    queryKey: ['product', article],
    queryFn: async ({ client, signal }): Promise<Product> => {
      const upstreams = await client.ensureQueryData(upstreamsQuery);
      const photoHost = findPhotoHost(upstreams, article);
      // No vol range covers this Article, so no Product can exist for it yet.
      if (photoHost === undefined) {
        throw new ProductNotFoundError(article);
      }

      const data = await fetchProductData(photoHost, article, signal);
      return {
        article,
        name: data.name,
        hasVideo: data.hasVideo,
        photos: Array.from({ length: data.photoCount }, (_, index) => {
          const number = index + 1;
          return {
            number,
            thumbnailUrl: photoUrl(photoHost, article, 'c246x328', number),
            downloadUrl: photoUrl(photoHost, article, photoDownloadSize(number, data.hqPhotoNumbers), number),
          };
        }),
      };
    },
    staleTime: PRODUCT_STALE_TIME,
  });
}
