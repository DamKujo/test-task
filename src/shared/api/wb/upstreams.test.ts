import upstreamsSample from '../../../../docs/reference/wb-media/upstreams.sample.json';
import type { ArticleId } from '@/shared/lib/article';
import { findPhotoHost, parseUpstreams } from './upstreams';

const article = (value: number) => value as ArticleId;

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

describe('parseUpstreams', () => {
  const photoMap = { method: 'range', hosts: [{ vol_range_from: 0, vol_range_to: 9, host: 'basket-01.wbbasket.ru' }] };

  it('ignores maps the app does not use, even when they have no ranges', () => {
    const upstreams = parseUpstreams({
      recommend: { mediabasket_route_map: [{ method: 'mod', hosts: [{ host: 'geo' }] }] },
      origin: {
        mediabasket_route_map: [photoMap],
        content_uuid_route_map: [{ method: 'uuid', hosts: [{ shard_name: 'a', host: 'b' }] }],
      },
    });

    expect(findPhotoHost(upstreams, article(1))).toBe('basket-01.wbbasket.ru');
  });

  it('skips entries of the photo map that are not ranges', () => {
    const upstreams = parseUpstreams({
      origin: { mediabasket_route_map: [{ method: 'mod', hosts: [{ host: 'geo' }] }, photoMap] },
    });

    expect(findPhotoHost(upstreams, article(1))).toBe('basket-01.wbbasket.ru');
  });

  it.each([
    ['not an object', 'oops'],
    ['no origin group', { recommend: { mediabasket_route_map: [photoMap] } }],
    ['no photo map', { origin: { videonme_route_map: [photoMap] } }],
    ['a photo map that is not a list', { origin: { mediabasket_route_map: photoMap } }],
    [
      'a range host without bounds',
      { origin: { mediabasket_route_map: [{ method: 'range', hosts: [{ host: 'basket-01.wbbasket.ru' }] }] } },
    ],
    [
      'a range host without a name',
      { origin: { mediabasket_route_map: [{ method: 'range', hosts: [{ vol_range_from: 0, vol_range_to: 9 }] }] } },
    ],
  ])('rejects a response with %s', (_label, response) => {
    expect(() => parseUpstreams(response)).toThrow();
  });
});
