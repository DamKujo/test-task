import upstreamsSample from '../../../../docs/reference/wb-media/upstreams.sample.json';
import type { ArticleId } from '@/shared/lib/article';
import { findPhotoHost, findVideoHost, parseUpstreams } from './upstreams';
import { cardUrl, photoUrl, videoPlaylistUrl } from './urls';

const article = 604174866 as ArticleId;
const upstreams = parseUpstreams(upstreamsSample);
const host = findPhotoHost(upstreams, article) ?? '';

describe('WB URLs for 604174866', () => {
  it('builds the card.json URL on basket-30', () => {
    expect(cardUrl(host, article)).toBe(
      'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/info/ru/card.json',
    );
  });

  it('builds a Photo URL for a size and Photo number', () => {
    expect(photoUrl(host, article, 'c246x328', 1)).toBe(
      'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/images/c246x328/1.webp',
    );
    expect(photoUrl(host, article, 'hq', 20)).toBe(
      'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/images/hq/20.webp',
    );
  });

  it('builds the Video playlist URL on videonme-basket-10', () => {
    const videoHost = findVideoHost(upstreams, article) ?? '';
    expect(videoPlaylistUrl(videoHost, article, '1440p')).toBe(
      'https://videonme-basket-10.wbbasket.ru/vol114/part60417/604174866/hls/1440p/index.m3u8',
    );
  });
});

describe('WB URLs for an Article above 2^31', () => {
  it('keeps the full Article and floors vol and part', () => {
    expect(cardUrl('basket-59.wbbasket.ru', 2_400_000_021 as ArticleId)).toBe(
      'https://basket-59.wbbasket.ru/vol24000/part2400000/2400000021/info/ru/card.json',
    );
  });

  it('keeps the full Article in the Video playlist URL', () => {
    // vol = 2400000021 % 144 = 117; part = floor(2400000021 / 1e4) = 240000.
    expect(videoPlaylistUrl('videonme-basket-10.wbbasket.ru', 2_400_000_021 as ArticleId, '720p')).toBe(
      'https://videonme-basket-10.wbbasket.ru/vol117/part240000/2400000021/hls/720p/index.m3u8',
    );
  });
});
