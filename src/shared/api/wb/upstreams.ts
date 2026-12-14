import type { ArticleId } from '@/shared/lib/article';
import { isRecord } from './isRecord';
import { photoVol, videoVol } from './urls';

interface HostRange {
  readonly from: number;
  readonly to: number;
  readonly host: string;
}

/** The parts of `cdn.wbbasket.ru/api/v3/upstreams` the app uses, already validated. */
export interface Upstreams {
  /** `origin.mediabasket_route_map`: hosts for Photos and `card.json`, keyed by `floor(article / 1e5)`. */
  readonly photoHosts: readonly HostRange[];
  /** `origin.videonme_route_map`: hosts for Videos, keyed by `article % 144`. Empty when that map is missing or invalid. */
  readonly videoHosts: readonly HostRange[];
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
  return {
    photoHosts: parseRangeMap(response['origin'], 'mediabasket_route_map'),
    videoHosts: parseVideoMap(response['origin']),
  };
}

/**
 * Only the Video download needs this map, so a missing or invalid one must not break Photo
 * lookups: it serves no Video at all, and the Video download reports «Видео недоступно».
 */
function parseVideoMap(origin: Record<string, unknown>): HostRange[] {
  try {
    return parseRangeMap(origin, 'videonme_route_map');
  } catch {
    return [];
  }
}

function findHost(ranges: readonly HostRange[], vol: number): string | undefined {
  return ranges.find((range) => range.from <= vol && vol <= range.to)?.host;
}

/** The host serving the Article's Photos and `card.json`, or `undefined` when no range covers it. */
export function findPhotoHost(upstreams: Upstreams, article: ArticleId): string | undefined {
  return findHost(upstreams.photoHosts, photoVol(article));
}

/** The host serving the Article's Video, or `undefined` when no range covers it. */
export function findVideoHost(upstreams: Upstreams, article: ArticleId): string | undefined {
  return findHost(upstreams.videoHosts, videoVol(article));
}
