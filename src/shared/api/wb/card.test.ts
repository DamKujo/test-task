import { mapCard } from './card';

describe('mapCard', () => {
  it('maps a card with full media', () => {
    expect(
      mapCard({
        nm_id: 604174866,
        imt_name: 'Джинсы бананы широкие',
        media: { has_video: true, photo_count: 4, best_qualities_photos: [1, 2, 4] },
      }),
    ).toEqual({ name: 'Джинсы бананы широкие', photoCount: 4, hasVideo: true, hqPhotoNumbers: [1, 2, 4] });
  });

  it('treats a missing has_video as no Video', () => {
    expect(mapCard({ imt_name: 'Футболка', media: { photo_count: 2 } })).toMatchObject({
      photoCount: 2,
      hasVideo: false,
    });
  });

  it('treats media: {} as no Photos and no Video', () => {
    expect(mapCard({ imt_name: 'Пусто', media: {} })).toEqual({
      name: 'Пусто',
      photoCount: 0,
      hasVideo: false,
      hqPhotoNumbers: [],
    });
  });

  it('treats a missing best_qualities_photos as no hq Photos', () => {
    expect(mapCard({ imt_name: 'Старый товар', media: { has_video: true, photo_count: 5 } })).toEqual({
      name: 'Старый товар',
      photoCount: 5,
      hasVideo: true,
      hqPhotoNumbers: [],
    });
  });

  it.each([
    ['not an object', null],
    ['no product name', { media: { photo_count: 1 } }],
    ['a non-numeric photo count', { imt_name: 'x', media: { photo_count: '3' } }],
    ['non-numeric hq Photo numbers', { imt_name: 'x', media: { photo_count: 1, best_qualities_photos: ['1'] } }],
  ])('rejects a card with %s', (_label, card) => {
    expect(() => mapCard(card)).toThrow();
  });
});
