import type { Api } from '../api';
import type { Size } from '../types';

type Params = {
  nm: number;
  ranges: Api.HostRange[];
  size: Size;
  index?: number;
};

export function productImageUrl({ nm, ranges, size, index }: Params) {
  const vol = Math.floor(nm / 1e5);
  const part = Math.floor(nm / 1e3);

  const route = ranges.find(
    ({ vol_range_to, vol_range_from }) =>
      vol >= vol_range_from && vol <= vol_range_to,
  );

  if (route) {
    return `https://${route.host}/vol${vol}/part${part}/${nm}/images/${size}/${index}.webp`;
  }
}
