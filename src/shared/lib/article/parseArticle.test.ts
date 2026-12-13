import { parseArticle } from './parseArticle';

describe('parseArticle', () => {
  it('accepts a bare Article', () => {
    expect(parseArticle('604174866')).toBe(604174866);
  });

  it('takes the Article from a WB product link', () => {
    expect(parseArticle('https://www.wildberries.ru/catalog/604174866/detail.aspx')).toBe(604174866);
  });

  it('takes the Article from a WB link with a query string', () => {
    expect(parseArticle('https://www.wildberries.ru/catalog/604174866/detail.aspx?size=123')).toBe(604174866);
  });

  it('trims surrounding whitespace', () => {
    expect(parseArticle('  604174866\n')).toBe(604174866);
    expect(parseArticle('\t https://www.wildberries.ru/catalog/604174866/detail.aspx ')).toBe(604174866);
  });

  it('accepts Articles above 2^31', () => {
    expect(parseArticle('2400000021')).toBe(2400000021);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   '],
    ['zero', '0'],
    ['negative', '-5'],
    ['decimal', '12.5'],
    ['letters', 'abc'],
    ['digits with letters', '123abc'],
    ['inner whitespace', '604 174 866'],
    ['above MAX_SAFE_INTEGER', '9007199254740993'],
    ['link without a catalog number', 'https://www.wildberries.ru/brands/levis'],
    ['catalog link with a non-numeric id', 'https://www.wildberries.ru/catalog/abc/detail.aspx'],
  ])('rejects %s input', (_label, input) => {
    expect(parseArticle(input)).toBeNull();
  });
});
