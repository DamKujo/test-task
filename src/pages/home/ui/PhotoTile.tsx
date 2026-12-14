import { Box, Checkbox, Image } from '@mantine/core';
import type { Photo } from '@/entities/product';

interface PhotoTileProps {
  photo: Photo;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}

/** The whole tile is the checkbox's label, so a click anywhere on it toggles the Photo. */
export function PhotoTile({ photo, checked, disabled, onToggle }: PhotoTileProps) {
  return (
    <Box
      component="label"
      pos="relative"
      display="block"
      style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}
    >
      <Image
        src={photo.thumbnailUrl}
        alt={`Фото ${photo.number}`}
        radius="sm"
        loading="lazy"
        style={{ aspectRatio: '246 / 328', opacity: checked ? 1 : 0.5 }}
      />
      <Checkbox
        aria-label={`Фото ${photo.number}`}
        checked={checked}
        disabled={disabled}
        onChange={onToggle}
        pos="absolute"
        top={8}
        left={8}
      />
    </Box>
  );
}
