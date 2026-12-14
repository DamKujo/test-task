declare const articleBrand: unique symbol;

/** A Wildberries Article: a positive safe integer. It can exceed 2^31, so never use `|0` or `~~` on it. */
export type ArticleId = number & { readonly [articleBrand]: true };

const BARE_ARTICLE = /^\d+$/;
const CATALOG_LINK = /\/catalog\/(\d+)(?:[/?#]|$)/;

/** Parses a bare Article or a WB product link; returns `null` when the text is not a valid Article. */
export function parseArticle(input: string): ArticleId | null {
  const text = input.trim();
  const digits = BARE_ARTICLE.test(text) ? text : CATALOG_LINK.exec(text)?.[1];
  if (digits === undefined) {
    return null;
  }

  const value = Number(digits);
  return Number.isSafeInteger(value) && value > 0 ? (value as ArticleId) : null;
}
