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
  /** `origin.videonme_route_map`: hosts for Videos, keyed by `article % 144`. Invalid parts of that map are skipped. */
  readonly videoHosts: readonly HostRange[];
}

export const UPSTREAMS_URL = 'https://cdn.wbbasket.ru/api/v3/upstreams';

/** Called with the reason when part of a map is invalid. It throws, or returns to skip that part. */
type OnInvalid = (reason: string) => void;

/**
 * Validates only the maps the app uses. Other maps (and other groups) may use `mod` or `uuid`
 * entries without ranges, so they are ignored; so are non-`range` entries of a used map. A missing
 * map, a range entry without hosts and an invalid host go to `onInvalid`.
 */
function parseRangeMap(group: Record<string, unknown>, name: string, onInvalid: OnInvalid): HostRange[] {
  const map = group[name];
  if (!Array.isArray(map)) {
    onInvalid(`upstreams: origin.${name} is missing`);
    return [];
  }

  return map.flatMap((entry: unknown) => {
    if (!isRecord(entry) || entry['method'] !== 'range') {
      return [];
    }
    const hosts = entry['hosts'];
    if (!Array.isArray(hosts)) {
      onInvalid(`upstreams: origin.${name} has a range entry without hosts`);
      return [];
    }
    return hosts.flatMap((item: unknown): HostRange[] => {
      if (
        !isRecord(item) ||
        typeof item['host'] !== 'string' ||
        typeof item['vol_range_from'] !== 'number' ||
        typeof item['vol_range_to'] !== 'number'
      ) {
        onInvalid(`upstreams: origin.${name} has an invalid host range ${JSON.stringify(item)}`);
        return [];
      }
      return [{ from: item['vol_range_from'], to: item['vol_range_to'], host: item['host'] }];
    });
  });
}

/** Every lookup needs the photo map, so any problem in it fails the whole response. */
const rejectResponse: OnInvalid = (reason) => {
  throw new Error(reason);
};

/**
 * Only the Video download needs `videonme_route_map`, so a problem there must not break Photo
 * lookups. Only the invalid part is skipped, and logged so a WB schema change can be diagnosed.
 * A Video whose vol is left without a host reports «Видео недоступно».
 */
const skipVideoMapPart: OnInvalid = (reason) => {
  console.warn(`${reason}; skipped it, so Videos in its range are unavailable`);
};

export function parseUpstreams(response: unknown): Upstreams {
  if (!isRecord(response) || !isRecord(response['origin'])) {
    throw new Error('upstreams: the origin group is missing');
  }
  return {
    photoHosts: parseRangeMap(response['origin'], 'mediabasket_route_map', rejectResponse),
    videoHosts: parseRangeMap(response['origin'], 'videonme_route_map', skipVideoMapPart),
  };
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
