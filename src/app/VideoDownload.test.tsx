import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import upstreamsSample from '../../docs/reference/wb-media/upstreams.sample.json';
import { App } from './App';
import {
  jeansProductJson,
  jeansRoutes,
  json,
  PRODUCT_DATA_URL,
  requestedUrls,
  stubFetch,
  UPSTREAMS_URL,
  type Route,
} from './wbFetch.test-utils';

// mux.js is the boundary: no recorded MPEG-TS is checked in, so this stand-in "remuxes" by prefixing
// an init segment to the concatenated input. It records the progress bar as it was while converting.
const transmuxer = vi.hoisted(() => ({ progressBarWhileConverting: null as HTMLElement | null }));
vi.mock('mux.js/lib/mp4/transmuxer', () => ({
  Transmuxer: class {
    private readonly listeners: Record<string, ((payload?: unknown) => void)[]> = {};
    private readonly pushed: number[] = [];
    on(event: string, listener: (payload?: unknown) => void) {
      (this.listeners[event] ??= []).push(listener);
    }
    push(bytes: Uint8Array) {
      this.pushed.push(...bytes);
    }
    flush() {
      transmuxer.progressBarWhileConverting = document
        .querySelector<HTMLElement>('[role="progressbar"]')
        ?.cloneNode() as HTMLElement;
      const segment = { type: 'combined', initSegment: new Uint8Array([0]), data: new Uint8Array(this.pushed) };
      this.listeners['data']?.forEach((listener) => listener(segment));
      this.listeners['done']?.forEach((listener) => listener());
    }
  },
}));

const NO_VIDEO_DATA_URL = 'https://basket-10.wbbasket.ru/vol1500/part150000/150000000/info/ru/card.json';
const VIDEO_BASE = 'https://videonme-basket-10.wbbasket.ru/vol114/part60417/604174866/hls';
// Failing requests are retried after 300 ms and then 1 s.
const RETRIES_DONE = { timeout: 3000 };

const playlist = (...segments: string[]) =>
  `#EXTM3U\n#EXT-X-TARGETDURATION:5\n${segments.map((name) => `#EXTINF:2.5\n${name}\n`).join('')}#EXT-X-ENDLIST\n`;

const text = (body: string) => () => new Response(body);
const bytes = (...values: number[]) => () => new Response(new Uint8Array(values));
const status = (code: number) => () => new Response('', { status: code });

/** A route that answers only when told to and, like fetch, rejects when its request is aborted. */
function heldRoute() {
  const handle = {
    signal: undefined as AbortSignal | undefined,
    respond: (_response: Response) => {},
    route: ((init) => {
      const signal = init?.signal ?? undefined;
      handle.signal = signal;
      return new Promise<Response>((resolve, reject) => {
        handle.respond = resolve;
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }) satisfies Route,
  };
  return handle;
}

/** Captures what the app hands to the browser's save dialog. */
function captureSaves() {
  const blobs = new Map<string, Blob>();
  const saves: { fileName: string; blob: Blob }[] = [];
  let nextId = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = `blob:test/${nextId++}`;
    if (blob instanceof Blob) {
      blobs.set(url, blob);
    }
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    const blob = blobs.get(this.href);
    if (blob) {
      saves.push({ fileName: this.download, blob });
    }
  });
  return saves;
}

async function openModal(text: string) {
  render(<App />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Артикул или ссылка на товар' }), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Скачать фото и видео' }));
  return screen.findByRole('dialog');
}

const videoButton = (modal: HTMLElement) => within(modal).getByRole('button', { name: 'Скачать видео' });
const progressBar = (modal: HTMLElement) => within(modal).queryByRole('progressbar');

async function startVideoDownload(routes: Record<string, Route>) {
  const fetchMock = stubFetch({ ...jeansRoutes(), ...routes });
  const saves = captureSaves();
  const modal = await openModal('604174866');
  fireEvent.click(videoButton(modal));
  return { fetchMock, saves, modal };
}

const requestsTo = (fetchMock: ReturnType<typeof stubFetch>, url: string) =>
  requestedUrls(fetchMock).filter((requested) => requested === url).length;

const savedBytes = async (blob: Blob | undefined) => [...new Uint8Array((await blob?.arrayBuffer()) ?? [])];

beforeAll(() => {
  // jsdom has no object URLs; captureSaves() spies on these.
  URL.createObjectURL ??= () => '';
  URL.revokeObjectURL ??= () => {};
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Video download button', () => {
  it('sits next to «Скачать фото» for a Product with a Video', async () => {
    stubFetch(jeansRoutes());

    const modal = await openModal('604174866');

    expect(within(modal).getByRole('button', { name: 'Скачать фото' })).toBeEnabled();
    expect(videoButton(modal)).toBeEnabled();
  });

  it('is hidden for a Product without a Video', async () => {
    stubFetch({
      [UPSTREAMS_URL]: json(upstreamsSample),
      [NO_VIDEO_DATA_URL]: json({ imt_name: 'Футболка', media: { photo_count: 2 } }),
    });

    const modal = await openModal('150000000');

    expect(within(modal).getAllByRole('img')).toHaveLength(2);
    expect(within(modal).queryByRole('button', { name: 'Скачать видео' })).not.toBeInTheDocument();
  });

  it('is the only control for a Product with a Video and no Photos', async () => {
    stubFetch({
      [UPSTREAMS_URL]: json(upstreamsSample),
      [PRODUCT_DATA_URL]: json({ imt_name: 'Только видео', media: { has_video: true } }),
    });

    const modal = await openModal('604174866');

    expect(within(modal).getByText('У товара нет фото')).toBeInTheDocument();
    expect(within(modal).queryAllByRole('img')).toHaveLength(0);
    expect(within(modal).queryByRole('checkbox', { name: 'Выбрать все' })).not.toBeInTheDocument();
    expect(within(modal).queryByRole('button', { name: 'Скачать фото' })).not.toBeInTheDocument();
    expect(videoButton(modal)).toBeEnabled();
  });
});

describe('Video download', () => {
  it('saves {article}.mp4 remuxed from the segments in playlist order', async () => {
    const { saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(1, 1),
      [`${VIDEO_BASE}/1440p/2.ts`]: bytes(2),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]?.fileName).toBe(`${jeansProductJson.nm_id}.mp4`);
    expect(saves[0]?.blob.type).toBe('video/mp4');
    expect(await savedBytes(saves[0]?.blob)).toEqual([0, 1, 1, 2]);
    expect(progressBar(modal)).not.toBeInTheDocument();
  });

  it('falls back from 1440p to 1080p to 720p', async () => {
    const { fetchMock, saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/1080p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/720p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/720p/1.ts`]: bytes(7),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await savedBytes(saves[0]?.blob)).toEqual([0, 7]);
    expect(requestedUrls(fetchMock).filter((url) => url.endsWith('.m3u8'))).toEqual([
      `${VIDEO_BASE}/1440p/index.m3u8`,
      `${VIDEO_BASE}/1080p/index.m3u8`,
      `${VIDEO_BASE}/720p/index.m3u8`,
    ]);
  });

  it.each([
    ['no playlist answers 200', {}],
    [
      'the playlist is encrypted',
      { [`${VIDEO_BASE}/1440p/index.m3u8`]: text('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:2\n1.ts\n') },
    ],
    [
      'the playlist has fMP4 segments',
      { [`${VIDEO_BASE}/1440p/index.m3u8`]: text('#EXTM3U\n#EXT-X-MAP:URI="i.mp4"\n#EXTINF:2\n1.m4s\n') },
    ],
    [
      'the playlist has byte-range segments',
      { [`${VIDEO_BASE}/1440p/index.m3u8`]: text('#EXTM3U\n#EXTINF:2\n#EXT-X-BYTERANGE:1000@0\nall.ts\n') },
    ],
    [
      'the playlist has a discontinuity',
      { [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts').replace('#EXTINF', '#EXT-X-DISCONTINUITY\n#EXTINF')) },
    ],
  ])('shows «Видео недоступно» when %s', async (_label, routes: Record<string, Route>) => {
    const { saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/1080p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/720p/index.m3u8`]: status(404),
      ...routes,
    });

    expect(await within(modal).findByRole('alert')).toHaveTextContent('Видео недоступно');
    expect(saves).toHaveLength(0);
    expect(videoButton(modal)).toBeEnabled();
  });

  it('shows «Видео недоступно» for a broken Video map, which does not break the Photo lookup', async () => {
    const { origin } = upstreamsSample;
    const { saves, modal } = await startVideoDownload({
      [UPSTREAMS_URL]: json({ ...upstreamsSample, origin: { ...origin, videonme_route_map: 'broken' } }),
    });

    expect(within(modal).getAllByRole('img')).toHaveLength(jeansProductJson.media.photo_count);
    expect(await within(modal).findByRole('alert')).toHaveTextContent('Видео недоступно');
    expect(saves).toHaveLength(0);
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a 503', status(503)],
  ])('retries the playlist after %s instead of falling back', async (_label, failure: Route) => {
    let attempts = 0;
    const { fetchMock, saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: (init) => (++attempts < 3 ? failure(init) : text(playlist('1.ts'))()),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(5),
    });

    await waitFor(() => expect(saves).toHaveLength(1), RETRIES_DONE);
    expect(attempts).toBe(3);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1080p/index.m3u8`)).toBe(0);
  });

  it('shows «Не удалось скачать видео», not «Видео недоступно», when the playlist keeps failing', async () => {
    const { fetchMock, saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: status(503),
      [`${VIDEO_BASE}/1080p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/720p/index.m3u8`]: status(404),
    });

    expect(await within(modal).findByRole('alert', {}, RETRIES_DONE)).toHaveTextContent('Не удалось скачать видео');
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/index.m3u8`)).toBe(3);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1080p/index.m3u8`)).toBe(0);
    expect(saves).toHaveLength(0);
  });

  it('still converts and saves in a hidden tab, where frames never run', async () => {
    stubFetch({
      ...jeansRoutes(),
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(3),
    });
    const saves = captureSaves();
    const modal = await openModal('604174866');
    // A hidden tab: requestAnimationFrame callbacks are never called.
    const requestAnimationFrame = vi.fn(() => 0);
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame);

    fireEvent.click(videoButton(modal));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(requestAnimationFrame).toHaveBeenCalled();
    expect(await savedBytes(saves[0]?.blob)).toEqual([0, 3]);
  });

  it('retries a failing segment twice', async () => {
    let attempts = 0;
    const { saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: () =>
        ++attempts < 3 ? new Response('', { status: 500 }) : new Response(new Uint8Array([5])),
    });

    await waitFor(() => expect(saves).toHaveLength(1), RETRIES_DONE);
    expect(attempts).toBe(3);
  });

  it('shows «Не удалось скачать видео» and stops when a segment fails three times', async () => {
    const { fetchMock, saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: status(503),
      [`${VIDEO_BASE}/1440p/2.ts`]: bytes(2),
    });

    expect(await within(modal).findByRole('alert', {}, RETRIES_DONE)).toHaveTextContent('Не удалось скачать видео');
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/1.ts`)).toBe(3);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/2.ts`)).toBe(0);
    expect(saves).toHaveLength(0);
    expect(progressBar(modal)).not.toBeInTheDocument();
  });

  it('advances per segment, locks both downloads, then shows a striped bar while converting', async () => {
    const first = heldRoute();
    const second = heldRoute();
    const { saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: first.route,
      [`${VIDEO_BASE}/1440p/2.ts`]: second.route,
    });

    await waitFor(() => expect(first.signal).toBeDefined());
    expect(progressBar(modal)).toHaveAttribute('aria-valuenow', '0');
    // One download at a time, across the Photo and Video buttons.
    expect(videoButton(modal)).toBeDisabled();
    expect(within(modal).getByRole('button', { name: 'Скачать фото' })).toBeDisabled();

    first.respond(new Response(new Uint8Array([1])));
    await waitFor(() => expect(progressBar(modal)).toHaveAttribute('aria-valuenow', '50'));

    second.respond(new Response(new Uint8Array([2])));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(transmuxer.progressBarWhileConverting).toHaveAttribute('data-striped');
    expect(transmuxer.progressBarWhileConverting).toHaveAttribute('data-animated');
    expect(progressBar(modal)).not.toBeInTheDocument();
    expect(videoButton(modal)).toBeEnabled();
    expect(within(modal).getByRole('button', { name: 'Скачать фото' })).toBeEnabled();
  });

  it('stops on «Отмена», keeps the modal open and saves nothing', async () => {
    const segment = heldRoute();
    const { fetchMock, saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: segment.route,
      [`${VIDEO_BASE}/1440p/2.ts`]: bytes(2),
    });
    await waitFor(() => expect(segment.signal).toBeDefined());

    fireEvent.click(within(modal).getByRole('button', { name: 'Отмена' }));

    expect(segment.signal?.aborted).toBe(true);
    expect(progressBar(modal)).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(videoButton(modal)).toBeEnabled();
    // Give a wrongly continuing download the chance to request more or save.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/1.ts`)).toBe(1);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/2.ts`)).toBe(0);
    expect(saves).toHaveLength(0);
    expect(within(modal).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops when the modal closes and saves nothing', async () => {
    const segment = heldRoute();
    const { fetchMock, saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: segment.route,
      [`${VIDEO_BASE}/1440p/2.ts`]: bytes(2),
    });
    await waitFor(() => expect(segment.signal).toBeDefined());

    fireEvent.keyDown(modal, { key: 'Escape' });

    expect(segment.signal?.aborted).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/2.ts`)).toBe(0);
    expect(saves).toHaveLength(0);
  });
});
