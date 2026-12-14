import { useState } from 'react';
import type { Photo } from '@/entities/product';

const allNumbers = (photos: readonly Photo[]) => new Set(photos.map((photo) => photo.number));

export type SelectAllState = 'all' | 'some' | 'none';

/** Which Photos are checked. Starts with all of them; remount to start over. */
export function usePhotoSelection(photos: readonly Photo[]) {
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => allNumbers(photos));

  const selectAllState: SelectAllState =
    selected.size === 0 ? 'none' : selected.size === photos.length ? 'all' : 'some';

  return {
    isSelected: (photoNumber: number) => selected.has(photoNumber),
    /** The checked Photos, in WB's order. */
    selectedPhotos: photos.filter((photo) => selected.has(photo.number)),
    selectAllState,
    toggle(photoNumber: number) {
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(photoNumber)) {
          next.add(photoNumber);
        }
        return next;
      });
    },
    /** Checked or indeterminate clears everything; unchecked selects everything. */
    toggleAll() {
      setSelected(selectAllState === 'none' ? allNumbers(photos) : new Set());
    },
  };
}
