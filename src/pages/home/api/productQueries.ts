import { queryOptions } from '@tanstack/react-query';
import { fetchProductCard, fetchUpstreams, findPhotoHost, photoUrl } from '@/shared/api';
import type { ArticleId } from '@/shared/lib/article';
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
      if (photoHost === undefined) {
        throw new Error(`No photo host serves Article ${article}`);
      }

      const card = await fetchProductCard(photoHost, article, signal);
      return {
        article,
        name: card.name,
        hasVideo: card.hasVideo,
        photos: Array.from({ length: card.photoCount }, (_, index) => ({
          number: index + 1,
          thumbnailUrl: photoUrl(photoHost, article, 'c246x328', index + 1),
        })),
      };
    },
    staleTime: PRODUCT_STALE_TIME,
  });
}
