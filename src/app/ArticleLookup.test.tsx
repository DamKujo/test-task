import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import upstreamsSample from '../../docs/reference/wb-media/upstreams.sample.json';
import { App } from './App';

const UPSTREAMS_URL = 'https://cdn.wbbasket.ru/api/v3/upstreams';
const PRODUCT_DATA_URL = 'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/info/ru/card.json';

// Trimmed from the recorded Product data of 604174866 (docs/research/wb-media-download.md, Q2).
const jeansProductJson = {
  nm_id: 604174866,
  imt_name: 'Джинсы бананы широкие',
  media: {
    has_video: true,
    photo_count: 20,
    best_qualities_photos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 19, 20],
  },
};

type Route = () => Response | Promise<Response>;

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status });

function stubFetch(routes: Record<string, Route>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    const route = routes[url];
    if (!route) {
      throw new TypeError(`Failed to fetch ${url}`);
    }
    return route();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const productDataRequests = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls.filter(([input]) => String(input) === PRODUCT_DATA_URL).length;

const input = () => screen.getByRole('textbox', { name: 'Артикул или ссылка на товар' });
const button = () => screen.getByRole('button', { name: 'Скачать фото и видео' });

function search(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.click(button());
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Article lookup', () => {
  it.each([
    ['a bare Article', '604174866'],
    ['a WB link', 'https://www.wildberries.ru/catalog/604174866/detail.aspx'],
  ])('opens the Photo modal for %s', async (_label, text) => {
    stubFetch({ [UPSTREAMS_URL]: json(upstreamsSample), [PRODUCT_DATA_URL]: json(jeansProductJson) });
    render(<App />);

    search(text);

    const modal = await screen.findByRole('dialog', { name: 'Скачать фото: Джинсы бананы широкие' });
    const thumbnails = within(modal).getAllByRole('img');
    expect(thumbnails).toHaveLength(20);
    expect(thumbnails[0]).toHaveAttribute(
      'src',
      'https://basket-30.wbbasket.ru/vol6041/part604174/604174866/images/c246x328/1.webp',
    );
    expect(thumbnails[19]).toHaveAttribute('src', expect.stringMatching(/\/images\/c246x328\/20\.webp$/));
  });

  it('enables the button only for a valid Article and hints on invalid text', () => {
    render(<App />);

    expect(button()).toBeDisabled();
    expect(screen.queryByText('Введите артикул или ссылку на товар')).not.toBeInTheDocument();

    fireEvent.change(input(), { target: { value: 'abc' } });
    expect(button()).toBeDisabled();
    expect(screen.getByText('Введите артикул или ссылку на товар')).toBeInTheDocument();

    fireEvent.change(input(), { target: { value: ' 604174866 ' } });
    expect(button()).toBeEnabled();
    expect(screen.queryByText('Введите артикул или ссылку на товар')).not.toBeInTheDocument();
  });

  it('shows a loader and locks the input while searching', async () => {
    let respond: (response: Response) => void = () => {};
    stubFetch({
      [UPSTREAMS_URL]: json(upstreamsSample),
      [PRODUCT_DATA_URL]: () => new Promise<Response>((resolve) => (respond = resolve)),
    });
    render(<App />);

    search('604174866');

    await waitFor(() => expect(input()).toBeDisabled());
    expect(button()).toHaveAttribute('data-loading');
    respond(new Response(JSON.stringify(jeansProductJson)));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(input()).toBeEnabled();
  });

  it.each([
    ['the Product does not exist', { [PRODUCT_DATA_URL]: json({}, 404) }, 'Товар с артикулом 604174866 не найден'],
    ['the Product data fails to load', {}, 'Не удалось загрузить данные, попробуйте ещё раз'],
    ['the CDN answers 500', { [PRODUCT_DATA_URL]: json({}, 500) }, 'Не удалось загрузить данные, попробуйте ещё раз'],
    [
      'the Product has no Photos and no Video',
      { [PRODUCT_DATA_URL]: json({ imt_name: 'Пусто', media: {} }) },
      'У товара нет фото и видео',
    ],
  ])('shows an error under the input and no modal when %s', async (_label, routes: Record<string, Route>, message) => {
    stubFetch({ [UPSTREAMS_URL]: json(upstreamsSample), ...routes });
    render(<App />);

    search('604174866');

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows not found for an Article past the last vol without requesting Product data', async () => {
    const fetchMock = stubFetch({ [UPSTREAMS_URL]: json(upstreamsSample) });
    render(<App />);

    search('3341400000');

    expect(await screen.findByText('Товар с артикулом 3341400000 не найден')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => String(url) !== UPSTREAMS_URL)).toHaveLength(0);
  });

  it('shows the network error when upstreams fail', async () => {
    stubFetch({});
    render(<App />);

    search('604174866');

    expect(await screen.findByText('Не удалось загрузить данные, попробуйте ещё раз')).toBeInTheDocument();
  });

  it('reopens the same Article within 5 minutes without refetching the Product data', async () => {
    const fetchMock = stubFetch({ [UPSTREAMS_URL]: json(upstreamsSample), [PRODUCT_DATA_URL]: json(jeansProductJson) });
    render(<App />);

    search('604174866');
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    search('604174866');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(productDataRequests(fetchMock)).toBe(1);
  });

  it('refetches the Product data after 5 minutes but reuses upstreams', async () => {
    const fetchMock = stubFetch({ [UPSTREAMS_URL]: json(upstreamsSample), [PRODUCT_DATA_URL]: json(jeansProductJson) });
    render(<App />);

    search('604174866');
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const later = Date.now() + 5 * 60_000 + 1;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    search('604174866');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(productDataRequests(fetchMock)).toBe(2);
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === UPSTREAMS_URL)).toHaveLength(1);
  });
});
