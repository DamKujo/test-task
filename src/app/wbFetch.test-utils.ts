// Recorded WB responses and a `fetch` stub shared by the App tests. No test hits live WB.
import upstreamsSample from '../../docs/reference/wb-media/upstreams.sample.json';

export const UPSTREAMS_URL = 'https://cdn.wbbasket.ru/api/v3/upstreams';
export const PRODUCT_DATA_URL = 'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/info/ru/card.json';
export const PHOTOS_BASE_URL = 'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/images';

// Trimmed from the recorded Product data of 604174866 (docs/research/wb-media-download.md, Q2).
export const jeansProductJson = {
  nm_id: 604174866,
  imt_name: 'Джинсы бананы широкие',
  media: {
    has_video: true,
    photo_count: 20,
    best_qualities_photos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 19, 20],
  },
};

export type Route = (init: RequestInit | undefined) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });

/** The routes that let the jeans Product (604174866) be found. */
export const jeansRoutes = (): Record<string, Route> => ({
  [UPSTREAMS_URL]: json(upstreamsSample),
  [PRODUCT_DATA_URL]: json(jeansProductJson),
});

export function stubFetch(routes: Record<string, Route>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const route = routes[url];
    if (!route) {
      throw new TypeError(`Failed to fetch ${url}`);
    }
    return route(init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export const requestedUrls = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls.map(([input]) => String(input));
