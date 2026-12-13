import { useMutation, useQueryClient } from '@tanstack/react-query';
import { productQuery } from '../api/productQueries';
import type { Product } from './product';
import { ProductNotFoundError } from '@/shared/api';
import type { ArticleId } from '@/shared/lib/article';

class NoMediaError extends Error {
  constructor() {
    super('The Product has no Photos and no Video');
    this.name = 'NoMediaError';
  }
}

/** Looks the Product up (from the cache when fresh) and rejects one with nothing to download. */
export function useProductLookup(onFound: (product: Product) => void) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (article: ArticleId) => {
      const product = await queryClient.fetchQuery(productQuery(article));
      if (product.photos.length === 0 && !product.hasVideo) {
        throw new NoMediaError();
      }
      return product;
    },
    onSuccess: onFound,
  });
}

export function lookupErrorMessage(error: Error): string {
  if (error instanceof ProductNotFoundError) {
    return `Товар с артикулом ${error.article} не найден`;
  }
  if (error instanceof NoMediaError) {
    return 'У товара нет фото и видео';
  }
  return 'Не удалось загрузить данные, попробуйте ещё раз';
}
