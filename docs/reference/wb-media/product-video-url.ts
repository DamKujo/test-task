import type { Api } from '../api';
import { type VideoQuality } from '../types';

type BaseParams = {
  nm: number;
  ranges: Api.HostRange[];
  size: VideoQuality;
  name: string;
};

export function productVideoUrl({ nm, ranges, size, name }: BaseParams) {
  const vol = nm % 144;
  const part = Math.floor(nm / 1e4);

  const route = ranges.find(
    ({ vol_range_to, vol_range_from }) =>
      vol >= vol_range_from && vol <= vol_range_to,
  );

  if (route) {
    return `https://${route.host}/vol${vol}/part${part}/${nm}/hls/${size}/${name}`;
  }
}
