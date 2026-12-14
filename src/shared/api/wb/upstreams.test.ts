import upstreamsSample from '../../../../docs/reference/wb-media/upstreams.sample.json';
import type { ArticleId } from '@/shared/lib/article';
import { findPhotoHost, findVideoHost, parseUpstreams } from './upstreams';

const article = (value: number) => value as ArticleId;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('findPhotoHost with the recorded upstreams', () => {
  const upstreams = parseUpstreams(upstreamsSample);

  it('finds the host of 604174866', () => {
    expect(findPhotoHost(upstreams, article(604174866))).toBe('basket-30.wbbasket.ru');
  });

  it('finds hosts on both sides of a vol boundary', () => {
    // basket-01 serves vol 0–143, basket-02 serves vol 144–287.
    expect(findPhotoHost(upstreams, article(1))).toBe('basket-01.wbbasket.ru');
    expect(findPhotoHost(upstreams, article(14_399_999))).toBe('basket-01.wbbasket.ru');
    expect(findPhotoHost(upstreams, article(14_400_000))).toBe('basket-02.wbbasket.ru');
  });

  it('finds the host of the last vol and none past it', () => {
    // basket-71 serves vol 32646–33413, the last range.
    expect(findPhotoHost(upstreams, article(3_341_399_999))).toBe('basket-71.wbbasket.ru');
    expect(findPhotoHost(upstreams, article(3_341_400_000))).toBeUndefined();
  });

  it('finds the host of an Article above 2^31', () => {
    // vol 24000; basket-59 serves vol 23430–24197 in the recorded sample.
    expect(findPhotoHost(upstreams, article(2_400_000_021))).toBe('basket-59.wbbasket.ru');
  });
});

describe('findVideoHost with the recorded upstreams', () => {
  const upstreams = parseUpstreams(upstreamsSample);

  it('finds the Video host of 604174866 by article % 144', () => {
    // 604174866 % 144 = 114; videonme-basket-10 serves vol 108–119.
    expect(findVideoHost(upstreams, article(604174866))).toBe('videonme-basket-10.wbbasket.ru');
  });

  it('finds Video hosts on both sides of a vol boundary and at both ends', () => {
    expect(findVideoHost(upstreams, article(144))).toBe('videonme-basket-01.wbbasket.ru');
    expect(findVideoHost(upstreams, article(11))).toBe('videonme-basket-01.wbbasket.ru');
    expect(findVideoHost(upstreams, article(12))).toBe('videonme-basket-02.wbbasket.ru');
    expect(findVideoHost(upstreams, article(143))).toBe('videonme-basket-12.wbbasket.ru');
  });
});

describe('parseUpstreams', () => {
  const photoMap = { method: 'range', hosts: [{ vol_range_from: 0, vol_range_to: 9, host: 'basket-01.wbbasket.ru' }] };
  const videoMap = {
    method: 'range',
    hosts: [{ vol_range_from: 0, vol_range_to: 143, host: 'videonme-basket-01.wbbasket.ru' }],
  };

  it('ignores maps the app does not use, even when they have no ranges', () => {
    const upstreams = parseUpstreams({
      recommend: { mediabasket_route_map: [{ method: 'mod', hosts: [{ host: 'geo' }] }] },
      origin: {
        mediabasket_route_map: [photoMap],
        videonme_route_map: [videoMap],
        content_uuid_route_map: [{ method: 'uuid', hosts: [{ shard_name: 'a', host: 'b' }] }],
      },
    });

    expect(findPhotoHost(upstreams, article(1))).toBe('basket-01.wbbasket.ru');
  });

  it('skips entries of the photo map that are not ranges', () => {
    const upstreams = parseUpstreams({
      origin: {
        mediabasket_route_map: [{ method: 'mod', hosts: [{ host: 'geo' }] }, photoMap],
        videonme_route_map: [videoMap],
      },
    });

    expect(findPhotoHost(upstreams, article(1))).toBe('basket-01.wbbasket.ru');
  });

  // Each case has a valid Video map, so only the named problem can make it throw.
  it.each([
    ['not an object', 'oops', /the origin group is missing/],
    ['no origin group', { recommend: { mediabasket_route_map: [photoMap] } }, /the origin group is missing/],
    ['no photo map', { origin: { videonme_route_map: [videoMap] } }, /mediabasket_route_map is missing/],
    [
      'a photo map that is not a list',
      { origin: { mediabasket_route_map: photoMap, videonme_route_map: [videoMap] } },
      /mediabasket_route_map is missing/,
    ],
    [
      'a photo range entry without hosts',
      { origin: { mediabasket_route_map: [{ method: 'range' }], videonme_route_map: [videoMap] } },
      /mediabasket_route_map has a range entry without hosts/,
    ],
    [
      'a photo range host without bounds',
      {
        origin: {
          mediabasket_route_map: [{ method: 'range', hosts: [{ host: 'basket-01.wbbasket.ru' }] }],
          videonme_route_map: [videoMap],
        },
      },
      /mediabasket_route_map has an invalid host range/,
    ],
    [
      'a photo range host without a name',
      {
        origin: {
          mediabasket_route_map: [{ method: 'range', hosts: [{ vol_range_from: 0, vol_range_to: 9 }] }],
          videonme_route_map: [videoMap],
        },
      },
      /mediabasket_route_map has an invalid host range/,
    ],
  ])('rejects a response with %s', (_label, response, message) => {
    expect(() => parseUpstreams(response)).toThrow(message);
  });

  it.each([
    ['missing', undefined],
    ['not a list', videoMap],
    ['a range entry without hosts', [{ method: 'range' }]],
    ['a range host without bounds', [{ method: 'range', hosts: [{ host: 'videonme-basket-01.wbbasket.ru' }] }]],
    ['a range host without a name', [{ method: 'range', hosts: [{ vol_range_from: 0, vol_range_to: 143 }] }]],
  ])('keeps Photo lookups working, finds no Video host and warns when the Video map is %s', (_label, brokenVideoMap) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const upstreams = parseUpstreams({
      origin: { mediabasket_route_map: [photoMap], videonme_route_map: brokenVideoMap },
    });

    expect(findPhotoHost(upstreams, article(1))).toBe('basket-01.wbbasket.ru');
    expect(findVideoHost(upstreams, article(1))).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^upstreams: origin\.videonme_route_map /));
  });

  it('skips only the invalid Video host, keeps the valid ones and warns why', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const videoHost = (from: number, to: number, host: string) => ({ vol_range_from: from, vol_range_to: to, host });

    const upstreams = parseUpstreams({
      origin: {
        mediabasket_route_map: [photoMap],
        videonme_route_map: [
          { method: 'range' },
          {
            method: 'range',
            hosts: [
              videoHost(0, 11, 'videonme-basket-01.wbbasket.ru'),
              { vol_range_from: 12, host: 'videonme-basket-02.wbbasket.ru' },
              videoHost(24, 35, 'videonme-basket-03.wbbasket.ru'),
            ],
          },
        ],
      },
    });

    expect(findVideoHost(upstreams, article(0))).toBe('videonme-basket-01.wbbasket.ru');
    expect(findVideoHost(upstreams, article(12))).toBeUndefined();
    expect(findVideoHost(upstreams, article(24))).toBe('videonme-basket-03.wbbasket.ru');
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('a range entry without hosts'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"host":"videonme-basket-02.wbbasket.ru"'));
  });
});
