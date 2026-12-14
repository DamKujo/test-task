import { Container, Paper, Stack, Title } from '@mantine/core';
import { useState } from 'react';
import type { Product } from '@/entities/product';
import { ArticleLookupForm } from './ArticleLookupForm';
import { PhotoModal } from './PhotoModal';

export function HomePage() {
  // The last found Product stays rendered while the modal plays its closing transition.
  const [product, setProduct] = useState<Product | null>(null);
  const [opened, setOpened] = useState(false);
  // A new key per opening remounts the modal, so selections never carry over.
  const [openingCount, setOpeningCount] = useState(0);

  function handleFound(found: Product) {
    setProduct(found);
    setOpened(true);
    setOpeningCount((count) => count + 1);
  }

  return (
    <Container size="sm" py="xl">
      <Stack>
        <Title order={1}>Скачать фото и видео товара WB</Title>
        <Paper bg="white" shadow="md" radius="lg" p="lg">
          <ArticleLookupForm onFound={handleFound} />
        </Paper>
      </Stack>
      {product && (
        <PhotoModal key={openingCount} product={product} opened={opened} onClose={() => setOpened(false)} />
      )}
    </Container>
  );
}
