import { Container, Stack, Title } from '@mantine/core';
import { useState } from 'react';
import type { Product } from '@/entities/product';
import { ArticleLookupForm } from './ArticleLookupForm';
import { PhotoModal } from './PhotoModal';

export function HomePage() {
  // The last found Product stays rendered while the modal plays its closing transition.
  const [product, setProduct] = useState<Product | null>(null);
  const [opened, setOpened] = useState(false);

  function handleFound(found: Product) {
    setProduct(found);
    setOpened(true);
  }

  return (
    <Container size="sm" py="xl">
      <Stack>
        <Title order={1}>Скачать фото и видео товара WB</Title>
        <ArticleLookupForm onFound={handleFound} />
      </Stack>
      {product && <PhotoModal product={product} opened={opened} onClose={() => setOpened(false)} />}
    </Container>
  );
}
