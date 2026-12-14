import { Image, Modal, SimpleGrid } from '@mantine/core';
import type { Product } from '@/entities/product';

interface PhotoModalProps {
  product: Product;
  opened: boolean;
  onClose: () => void;
}

export function PhotoModal({ product, opened, onClose }: PhotoModalProps) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Скачать фото: ${product.name}`}
      size="xl"
      // Long Product names wrap instead of being cut off.
      styles={{ title: { overflowWrap: 'anywhere' } }}
    >
      <SimpleGrid cols={{ base: 2, xs: 3, sm: 4 }} spacing="sm">
        {product.photos.map((photo) => (
          <Image
            key={photo.number}
            src={photo.thumbnailUrl}
            alt={`Фото ${photo.number}`}
            radius="sm"
            loading="lazy"
            style={{ aspectRatio: '246 / 328' }}
          />
        ))}
      </SimpleGrid>
    </Modal>
  );
}
