import type { ArticleId } from '@/shared/lib/article';
import { isRecord } from './isRecord';

interface HostRange {
  readonly from: number;
  readonly to: number;
  readonly host: string;
}

/** The parts of `cdn.wbbasket.ru/api/v3/upstreams` the app uses, already validated. */
export interface Upstreams {
  /** `origin.mediabasket_route_map`: hosts for Photos and `card.json`, keyed by `floor(article / 1e5)`. */
  readonly photoHosts: readonly HostRange[];
}

export const UPSTREAMS_URL = 'https://cdn.wbbasket.ru/api/v3/upstreams';

/**
 * Validates only the maps the app uses. Other maps (and other groups) may use `mod` or `uuid`
 * entries without ranges, so they are ignored; so are non-`range` entries of a used map.
 */
function parseRangeMap(group: Record<string, unknown>, name: string): HostRange[] {
  const map = group[name];
  if (!Array.isArray(map)) {
    throw new Error(`upstreams: origin.${name} is missing`);
  }

  return map.flatMap((entry: unknown) => {
    if (!isRecord(entry) || entry['method'] !== 'range') {
      return [];
    }
    const hosts = entry['hosts'];
    if (!Array.isArray(hosts)) {
      throw new Error(`upstreams: origin.${name} has a range entry without hosts`);
    }
    return hosts.map((item: unknown): HostRange => {
      if (
        !isRecord(item) ||
        typeof item['host'] !== 'string' ||
        typeof item['vol_range_from'] !== 'number' ||
        typeof item['vol_range_to'] !== 'number'
      ) {
        throw new Error(`upstreams: origin.${name} has an invalid host range`);
      }
      return { from: item['vol_range_from'], to: item['vol_range_to'], host: item['host'] };
    });
  });
}

export function parseUpstreams(response: unknown): Upstreams {
  if (!isRecord(response) || !isRecord(response['origin'])) {
    throw new Error('upstreams: the origin group is missing');
  }
  return { photoHosts: parseRangeMap(response['origin'], 'mediabasket_route_map') };
}

/** The vol of an Article in the photo basket layout. */
export function photoVol(article: ArticleId): number {
  return Math.floor(article / 1e5);
}

/** The host serving the Article's Photos and `card.json`, or `undefined` when no range covers it. */
export function findPhotoHost(upstreams: Upstreams, article: ArticleId): string | undefined {
  const vol = photoVol(article);
  return upstreams.photoHosts.find((range) => range.from <= vol && vol <= range.to)?.host;
}
