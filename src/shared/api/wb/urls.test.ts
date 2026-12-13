import upstreamsSample from '../../../../docs/reference/wb-media/upstreams.sample.json';
import type { ArticleId } from '@/shared/lib/article';
import { findPhotoHost, parseUpstreams } from './upstreams';
import { cardUrl, photoUrl } from './urls';

const article = 604174866 as ArticleId;
const host = findPhotoHost(parseUpstreams(upstreamsSample), article) ?? '';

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
});

describe('WB URLs for an Article above 2^31', () => {
  it('keeps the full Article and floors vol and part', () => {
    expect(cardUrl('basket-59.wbbasket.ru', 2_400_000_021 as ArticleId)).toBe(
      'https://basket-59.wbbasket.ru/vol24000/part2400000/2400000021/info/ru/card.json',
    );
  });
});
