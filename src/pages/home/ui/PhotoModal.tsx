import { Button, Checkbox, Group, Modal, ScrollArea, SimpleGrid, Stack, Text } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import type { Product } from '@/entities/product';
import { photoZipTask } from '@/features/download-photos';
import { videoDownloadTask } from '@/features/download-video';
import { useDownload } from '@/shared/lib/download';
import { DownloadProgress } from '@/shared/ui/download-progress';
import { usePhotoSelection } from '../model/usePhotoSelection';
import { PhotoTile } from './PhotoTile';

interface PhotoModalProps {
  product: Product;
  opened: boolean;
  onClose: () => void;
}

export function PhotoModal({ product, opened, onClose }: PhotoModalProps) {
  const queryClient = useQueryClient();
  const selection = usePhotoSelection(product.photos);
  const download = useDownload();
  // One download at a time: while it runs, every download control is locked.
  const locked = download.isRunning;
  const hasPhotos = product.photos.length > 0;

  function handleClose() {
    download.cancel();
    onClose();
  }

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title={`${modalTitle(hasPhotos, product.hasVideo)}: ${product.name}`}
      size="xl"
      styles={{
        // Long Product names wrap instead of being cut off.
        title: { overflowWrap: 'anywhere' },
        // The content and body are flex columns capped at the viewport height, so only the
        // grid's ScrollArea scrolls and the action row above it stays in view.
        content: { display: 'flex', flexDirection: 'column' },
        body: { display: 'flex', flexDirection: 'column', minHeight: 0 },
      }}
    >
      <Stack gap="sm" style={{ minHeight: 0 }}>
        {/* Wraps on narrow screens, so the buttons move under «Выбрать все» instead of overflowing. */}
        <Group justify="space-between" gap="xs">
          {hasPhotos && (
            <Checkbox
              label="Выбрать все"
              checked={selection.selectAllState === 'all'}
              indeterminate={selection.selectAllState === 'some'}
              onChange={selection.toggleAll}
              disabled={locked}
            />
          )}
          {/* The download actions, right-aligned. A new download is one more Button here. */}
          <Group gap="xs" ml="auto">
            {hasPhotos && (
              <Button
                disabled={locked || selection.selectAllState === 'none'}
                onClick={() => download.start(photoZipTask(product.article, selection.selectedPhotos))}
              >
                Скачать фото
              </Button>
            )}
            {product.hasVideo && (
              <Button
                disabled={locked}
                onClick={() => download.start(videoDownloadTask(queryClient, product.article))}
              >
                Скачать видео
              </Button>
            )}
          </Group>
        </Group>

        {download.isRunning && <DownloadProgress progress={download.progress} onCancel={download.cancel} />}
        {download.error && (
          <Text c="red" size="sm" role="alert">
            {download.error}
          </Text>
        )}

        {hasPhotos ? (
          <ScrollArea.Autosize type="auto" offsetScrollbars="y">
            <SimpleGrid cols={{ base: 2, xs: 3, sm: 4 }} spacing="sm">
              {product.photos.map((photo) => (
                <PhotoTile
                  key={photo.number}
                  photo={photo}
                  checked={selection.isSelected(photo.number)}
                  disabled={locked}
                  onToggle={() => selection.toggle(photo.number)}
                />
              ))}
            </SimpleGrid>
          </ScrollArea.Autosize>
        ) : (
          <Text c="dimmed">У товара нет фото</Text>
        )}
      </Stack>
    </Modal>
  );
}

/** The title names what the Product has. A Product with neither is never opened in the modal. */
function modalTitle(hasPhotos: boolean, hasVideo: boolean) {
  if (hasPhotos && hasVideo) {
    return 'Скачать фото и видео';
  }
  return hasPhotos ? 'Скачать фото' : 'Скачать видео';
}
