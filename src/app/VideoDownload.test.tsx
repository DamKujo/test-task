import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { inspect } from 'mux.js/lib/tools/mp4-inspector';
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

// mux.js is the boundary: this stand-in "remuxes" by prefixing an init segment to the concatenated
// input, so these tests need no real MPEG-TS. It records the progress bar as it was while converting.
const transmuxer = vi.hoisted(() => {
  // The smallest init segment with a duration: a `moov` holding only a version-0 `mvhd`
  // (timescale 90 kHz) whose duration reads "unknown", as mux.js writes it.
  const initSegment = new Uint8Array(8 + 108);
  const view = new DataView(initSegment.buffer);
  const encoder = new TextEncoder();
  view.setUint32(0, initSegment.length);
  initSegment.set(encoder.encode('moov'), 4);
  view.setUint32(8, 108);
  initSegment.set(encoder.encode('mvhd'), 12);
  view.setUint32(16 + 12, 90000); // after version, flags, creation and modification times
  view.setUint32(16 + 16, 0xffffffff);
  return { initSegment, progressBarWhileConverting: null as HTMLElement | null };
});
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
      const segment = { type: 'combined', initSegment: transmuxer.initSegment, data: new Uint8Array(this.pushed) };
      this.listeners['data']?.forEach((listener) => listener(segment));
      this.listeners['done']?.forEach((listener) => listener());
    }
  },
}));

// Same attempts, but no real backoff between them, so the retry tests take no wall-clock time.
// withRetries' own tests cover the delays with fake timers.
vi.mock('@/shared/lib/retry', async (importOriginal) => {
  const retry = await importOriginal<typeof import('@/shared/lib/retry')>();
  return {
    ...retry,
    withRetries: <T,>(attempt: () => Promise<T>, signal: AbortSignal) =>
      retry.withRetries(attempt, signal, retry.RETRY_DELAYS_MS.map(() => 0)),
  };
});

const NO_VIDEO_DATA_URL = 'https://basket-10.wbbasket.ru/vol1500/part150000/150000000/info/ru/card.json';
const VIDEO_BASE = 'https://videonme-basket-10.wbbasket.ru/vol114/part60417/604174866/hls';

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

/** Starts a one-segment download in a visible tab whose frames never run. */
async function startVideoDownloadWithoutFrames() {
  const frames = vi.fn(() => 0);
  vi.stubGlobal('requestAnimationFrame', frames);
  const started = await startVideoDownload({
    [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts')),
    [`${VIDEO_BASE}/1440p/1.ts`]: bytes(3),
  });
  await waitFor(() => expect(frames).toHaveBeenCalled());
  return started;
}

async function startVideoDownload(routes: Record<string, Route>) {
  const fetchMock = stubFetch({ ...jeansRoutes(), ...routes });
  const saves = captureSaves();
  const modal = await openModal('604174866');
  fireEvent.click(videoButton(modal));
  return { fetchMock, saves, modal };
}

const requestsTo = (fetchMock: ReturnType<typeof stubFetch>, url: string) =>
  requestedUrls(fetchMock).filter((requested) => requested === url).length;

const savedMp4 = async (blob: Blob | undefined) => new Uint8Array((await blob?.arrayBuffer()) ?? []);
/** The saved MP4 after the stand-in's init segment: the segment bytes the transmuxer was given. */
const savedSegmentBytes = async (blob: Blob | undefined) =>
  [...(await savedMp4(blob)).slice(transmuxer.initSegment.length)];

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

    // Mantine names the dialog only once its title has mounted, so wait for the name.
    expect(await screen.findByRole('dialog', { name: 'Скачать видео: Только видео' })).toBe(modal);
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
    expect(await savedSegmentBytes(saves[0]?.blob)).toEqual([1, 1, 2]);
    expect(progressBar(modal)).not.toBeInTheDocument();
  });

  it("writes the playlist's total length into the MP4", async () => {
    const { saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text('#EXTM3U\n#EXTINF:4.433,\n1.ts\n#EXTINF:2.6,\n2.ts\n#EXT-X-ENDLIST\n'),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(1),
      [`${VIDEO_BASE}/1440p/2.ts`]: bytes(2),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    // Only the init segment holds boxes; the stand-in's "fragments" are the raw input.
    const [moov] = inspect((await savedMp4(saves[0]?.blob)).slice(0, transmuxer.initSegment.length));
    // 7.033 s at 90 kHz.
    expect(moov?.boxes?.find((box) => box.type === 'mvhd')?.duration).toBe(632_970);
  });

  it('falls back from 1440p to 1080p to 720p', async () => {
    const { fetchMock, saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/1080p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/720p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/720p/1.ts`]: bytes(7),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await savedSegmentBytes(saves[0]?.blob)).toEqual([7]);
    expect(requestedUrls(fetchMock).filter((url) => url.endsWith('.m3u8'))).toEqual([
      `${VIDEO_BASE}/1440p/index.m3u8`,
      `${VIDEO_BASE}/1080p/index.m3u8`,
      `${VIDEO_BASE}/720p/index.m3u8`,
    ]);
  });

  it('falls back at once, without retrying, on any 4xx', async () => {
    const { fetchMock, saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: status(403),
      [`${VIDEO_BASE}/1080p/index.m3u8`]: status(410),
      [`${VIDEO_BASE}/720p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/720p/1.ts`]: bytes(7),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(requestedUrls(fetchMock).filter((url) => url.endsWith('.m3u8'))).toEqual([
      `${VIDEO_BASE}/1440p/index.m3u8`,
      `${VIDEO_BASE}/1080p/index.m3u8`,
      `${VIDEO_BASE}/720p/index.m3u8`,
    ]);
  });

  it.each([
    ['every quality answers 404', {}],
    [
      'every quality answers some 4xx',
      {
        [`${VIDEO_BASE}/1440p/index.m3u8`]: status(403),
        [`${VIDEO_BASE}/1080p/index.m3u8`]: status(410),
      },
    ],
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
    vi.spyOn(console, 'warn').mockImplementation(() => {});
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
  ])('retries the playlist after %s before falling back', async (_label, failure: Route) => {
    let attempts = 0;
    const { fetchMock, saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: (init) => (++attempts < 3 ? failure(init) : text(playlist('1.ts'))()),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(5),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(attempts).toBe(3);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1080p/index.m3u8`)).toBe(0);
  });

  it('falls back to the next quality when the playlist keeps failing', async () => {
    const { fetchMock, saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: () => Promise.reject(new TypeError('Failed to fetch')),
      [`${VIDEO_BASE}/1080p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/1080p/1.ts`]: bytes(8),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await savedSegmentBytes(saves[0]?.blob)).toEqual([8]);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/index.m3u8`)).toBe(3);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1080p/index.m3u8`)).toBe(1);
  });

  it.each([
    ['1440p kept failing with 5xx', { [`${VIDEO_BASE}/1440p/index.m3u8`]: status(503) }],
    [
      'every quality kept failing',
      {
        [`${VIDEO_BASE}/1440p/index.m3u8`]: status(503),
        [`${VIDEO_BASE}/1080p/index.m3u8`]: status(500),
        [`${VIDEO_BASE}/720p/index.m3u8`]: () => Promise.reject(new TypeError('Failed to fetch')),
      },
    ],
  ])('shows «Не удалось скачать видео», not «Видео недоступно», when %s', async (_label, routes: Record<string, Route>) => {
    const { fetchMock, saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1080p/index.m3u8`]: status(404),
      [`${VIDEO_BASE}/720p/index.m3u8`]: status(404),
      ...routes,
    });

    expect(await within(modal).findByRole('alert')).toHaveTextContent('Не удалось скачать видео');
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/1440p/index.m3u8`)).toBe(3);
    expect(requestsTo(fetchMock, `${VIDEO_BASE}/720p/index.m3u8`)).toBeGreaterThan(0);
    expect(saves).toHaveLength(0);
  });

  it('waits for a frame before converting in a visible tab, however long it takes', async () => {
    stubFetch({
      ...jeansRoutes(),
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(3),
    });
    const saves = captureSaves();
    const modal = await openModal('604174866');
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));

    fireEvent.click(videoButton(modal));

    await waitFor(() => expect(frames).toHaveLength(1));
    // Longer than any fallback timer would wait.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(saves).toHaveLength(0);
    expect(progressBar(modal)).toHaveAttribute('data-striped');

    frames[0]?.(performance.now());
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(transmuxer.progressBarWhileConverting).toHaveAttribute('data-striped');
  });

  it('goes on without the frame when the tab is hidden while waiting for it', async () => {
    const { saves } = await startVideoDownloadWithoutFrames();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(saves).toHaveLength(0);

    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(await savedSegmentBytes(saves[0]?.blob)).toEqual([3]);
  });

  it('still converts and saves in a hidden tab, where frames never run', async () => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    stubFetch({
      ...jeansRoutes(),
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: bytes(3),
    });
    const saves = captureSaves();
    const modal = await openModal('604174866');
    // Hidden tabs never run frames, so the app must not wait for one.
    const requestAnimationFrame = vi.fn(() => 0);
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame);

    fireEvent.click(videoButton(modal));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(requestAnimationFrame).not.toHaveBeenCalled();
    expect(await savedSegmentBytes(saves[0]?.blob)).toEqual([3]);
  });

  it('retries a failing segment twice', async () => {
    let attempts = 0;
    const { saves } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: () =>
        ++attempts < 3 ? new Response('', { status: 500 }) : new Response(new Uint8Array([5])),
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(attempts).toBe(3);
  });

  it('shows «Не удалось скачать видео» and stops when a segment fails three times', async () => {
    const { fetchMock, saves, modal } = await startVideoDownload({
      [`${VIDEO_BASE}/1440p/index.m3u8`]: text(playlist('1.ts', '2.ts')),
      [`${VIDEO_BASE}/1440p/1.ts`]: status(503),
      [`${VIDEO_BASE}/1440p/2.ts`]: bytes(2),
    });

    expect(await within(modal).findByRole('alert', {})).toHaveTextContent('Не удалось скачать видео');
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
