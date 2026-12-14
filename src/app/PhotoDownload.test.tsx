import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { unzipSync } from 'fflate';
import { App } from './App';
import { jeansRoutes, PHOTOS_BASE_URL, requestedUrls, stubFetch, type Route } from './wbFetch.test-utils';

// 604174866 has no `hq` size for Photos 16 and 17.
const BIG_ONLY_PHOTOS = [16, 17];
const SIZE_MARK = { big: 1, hq: 2 } as const;
type DownloadSize = keyof typeof SIZE_MARK;

const downloadSize = (photoNumber: number): DownloadSize => (BIG_ONLY_PHOTOS.includes(photoNumber) ? 'big' : 'hq');
const photoUrl = (photoNumber: number) => `${PHOTOS_BASE_URL}/${downloadSize(photoNumber)}/${photoNumber}.webp`;

/** Photo bytes that tell which Photo and size were fetched: [number, size mark]. */
const photoBytes = (photoNumber: number, size: DownloadSize) => new Uint8Array([photoNumber, SIZE_MARK[size]]);

/** The full-size Photos of 604174866; `override` replaces the route of some of them. */
function photoRoutes(override: (photoNumber: number) => Route | undefined = () => undefined): Record<string, Route> {
  const routes: Record<string, Route> = {};
  for (let photoNumber = 1; photoNumber <= 20; photoNumber++) {
    routes[photoUrl(photoNumber)] =
      override(photoNumber) ?? (() => new Response(photoBytes(photoNumber, downloadSize(photoNumber))));
  }
  return routes;
}

/** A route that answers only when told to, and reports whether its request was aborted. */
function heldRoute() {
  let signal: AbortSignal | undefined;
  let respond: () => void = () => {};
  const route: Route = (init) => {
    signal = init?.signal ?? undefined;
    return new Promise<Response>((resolve, reject) => {
      respond = () => resolve(new Response(new Uint8Array([0])));
      // Like a real fetch, an aborted request rejects.
      signal?.addEventListener('abort', () => reject(signal?.reason), { once: true });
    });
  };
  return { route, respond: () => respond(), wasAborted: () => signal?.aborted === true };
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

async function zipEntries(blob: Blob) {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()));
}

async function openJeansModal() {
  render(<App />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Артикул или ссылка на товар' }), {
    target: { value: '604174866' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Скачать фото и видео' }));
  return screen.findByRole('dialog', { name: 'Скачать фото и видео: Джинсы бананы широкие' });
}

const photoCheckbox = (modal: HTMLElement, photoNumber: number) =>
  within(modal).getByRole('checkbox', { name: `Фото ${photoNumber}` });
const selectAll = (modal: HTMLElement) => within(modal).getByRole('checkbox', { name: 'Выбрать все' });
const downloadPhotosButton = (modal: HTMLElement) => within(modal).getByRole('button', { name: 'Скачать фото' });

beforeAll(() => {
  // jsdom has no object URLs; captureSaves() spies on these.
  URL.createObjectURL ??= () => '';
  URL.revokeObjectURL ??= () => {};
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Photo selection', () => {
  it('opens with every Photo checked', async () => {
    stubFetch(jeansRoutes());
    const modal = await openJeansModal();

    const photoCheckboxes = within(modal)
      .getAllByRole('checkbox')
      .filter((checkbox) => checkbox !== selectAll(modal));
    expect(photoCheckboxes).toHaveLength(20);
    photoCheckboxes.forEach((checkbox) => expect(checkbox).toBeChecked());
    expect(selectAll(modal)).toBeChecked();
    expect(downloadPhotosButton(modal)).toBeEnabled();
  });

  it('toggles a Photo when its tile is clicked anywhere', async () => {
    stubFetch(jeansRoutes());
    const modal = await openJeansModal();

    fireEvent.click(within(modal).getByRole('img', { name: 'Фото 3' }));
    expect(photoCheckbox(modal, 3)).not.toBeChecked();

    fireEvent.click(photoCheckbox(modal, 3));
    expect(photoCheckbox(modal, 3)).toBeChecked();
  });

  it('shows «Выбрать все» as checked, indeterminate or unchecked and selects or clears everything', async () => {
    stubFetch(jeansRoutes());
    const modal = await openJeansModal();

    fireEvent.click(photoCheckbox(modal, 1));
    expect(selectAll(modal)).not.toBeChecked();
    expect(selectAll(modal)).toHaveAttribute('data-indeterminate', 'true');

    // Indeterminate → clears all.
    fireEvent.click(selectAll(modal));
    expect(photoCheckbox(modal, 2)).not.toBeChecked();
    expect(selectAll(modal)).not.toBeChecked();
    expect(selectAll(modal)).not.toHaveAttribute('data-indeterminate');
    expect(downloadPhotosButton(modal)).toBeDisabled();

    // Unchecked → selects all.
    fireEvent.click(selectAll(modal));
    expect(photoCheckbox(modal, 1)).toBeChecked();
    expect(selectAll(modal)).toBeChecked();

    // Checked → clears all.
    fireEvent.click(selectAll(modal));
    expect(photoCheckbox(modal, 20)).not.toBeChecked();
  });

  it('checks every Photo again when the modal is reopened', async () => {
    stubFetch(jeansRoutes());
    const modal = await openJeansModal();
    fireEvent.click(photoCheckbox(modal, 5));
    fireEvent.keyDown(modal, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Скачать фото и видео' }));
    const reopened = await screen.findByRole('dialog', { name: 'Скачать фото и видео: Джинсы бананы широкие' });
    expect(photoCheckbox(reopened, 5)).toBeChecked();
  });
});

describe('Photo ZIP download', () => {
  it('saves only the checked Photos, as hq when WB has it and big otherwise', async () => {
    const fetchMock = stubFetch({ ...jeansRoutes(), ...photoRoutes() });
    const saves = captureSaves();
    const modal = await openJeansModal();
    fireEvent.click(photoCheckbox(modal, 2));
    fireEvent.click(photoCheckbox(modal, 5));

    fireEvent.click(downloadPhotosButton(modal));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]?.fileName).toBe('604174866_photos.zip');
    const entries = await zipEntries(saves[0]!.blob);
    const expectedNumbers = [1, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    expect(Object.keys(entries)).toEqual(expectedNumbers.map((photoNumber) => `604174866_${photoNumber}.webp`));
    expect(entries['604174866_16.webp']).toEqual(photoBytes(16, 'big'));
    expect(entries['604174866_17.webp']).toEqual(photoBytes(17, 'big'));
    expect(entries['604174866_18.webp']).toEqual(photoBytes(18, 'hq'));
    expect(requestedUrls(fetchMock)).not.toContain(photoUrl(2));
    // A plain fetch: only an abort signal, no credentials and no custom headers.
    const photoRequest = fetchMock.mock.calls.find(([url]) => String(url) === photoUrl(1));
    expect(Object.keys(photoRequest?.[1] ?? {})).toEqual(['signal']);
  });

  it('retries a failing Photo twice, after a short backoff, before giving up on it', async () => {
    let photo4Attempts = 0;
    const fetchMock = stubFetch({
      ...jeansRoutes(),
      ...photoRoutes((photoNumber) =>
        photoNumber === 4
          ? () => (++photo4Attempts < 3 ? new Response(null, { status: 503 }) : new Response(photoBytes(4, 'hq')))
          : undefined,
      ),
    });
    const saves = captureSaves();
    const modal = await openJeansModal();

    fireEvent.click(downloadPhotosButton(modal));

    // The retries wait 300 ms and then 1 s.
    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    expect(Object.keys(await zipEntries(saves[0]!.blob))).toHaveLength(20);
    expect(requestedUrls(fetchMock).filter((url) => url === photoUrl(4))).toHaveLength(3);
  });

  it('names a Photo that keeps failing, aborts the other Photos and saves no partial ZIP', async () => {
    const photo1 = heldRoute();
    const fetchMock = stubFetch({
      ...jeansRoutes(),
      ...photoRoutes((photoNumber) => {
        if (photoNumber === 1) {
          return photo1.route;
        }
        return photoNumber === 7 ? () => new Response(null, { status: 500 }) : undefined;
      }),
    });
    const saves = captureSaves();
    const modal = await openJeansModal();

    fireEvent.click(downloadPhotosButton(modal));

    expect(await within(modal).findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent(
      'Не удалось скачать фото: 7',
    );
    expect(photo1.wasAborted()).toBe(true);
    expect(saves).toHaveLength(0);
    expect(requestedUrls(fetchMock).filter((url) => url === photoUrl(7))).toHaveLength(3);
    expect(within(modal).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(downloadPhotosButton(modal)).toBeEnabled();
  });
});

describe('A running Photo download', () => {
  /** Starts a download of Photos 1 and 2 only, both held until told to answer. */
  async function startHeldDownload() {
    const photo1 = heldRoute();
    const photo2 = heldRoute();
    const fetchMock = stubFetch({
      ...jeansRoutes(),
      [photoUrl(1)]: photo1.route,
      [photoUrl(2)]: photo2.route,
    });
    const saves = captureSaves();
    const modal = await openJeansModal();
    fireEvent.click(selectAll(modal));
    fireEvent.click(photoCheckbox(modal, 1));
    fireEvent.click(photoCheckbox(modal, 2));
    fireEvent.click(downloadPhotosButton(modal));
    await waitFor(() => expect(requestedUrls(fetchMock)).toContain(photoUrl(2)));
    return { modal, saves, fetchMock, photo1, photo2 };
  }

  const progressValue = (modal: HTMLElement) => within(modal).getByRole('progressbar').getAttribute('aria-valuenow');

  it('shows its progress, locks the controls, and clears both when the ZIP is saved', async () => {
    const { modal, saves, photo1, photo2 } = await startHeldDownload();

    expect(progressValue(modal)).toBe('0');
    expect(downloadPhotosButton(modal)).toBeDisabled();
    expect(selectAll(modal)).toBeDisabled();
    expect(photoCheckbox(modal, 1)).toBeDisabled();

    photo1.respond();
    await waitFor(() => expect(progressValue(modal)).toBe('50'));

    photo2.respond();
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(within(modal).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(downloadPhotosButton(modal)).toBeEnabled();
    expect(photoCheckbox(modal, 1)).toBeEnabled();
  });

  it('stops on «Отмена», keeps the modal open and saves nothing', async () => {
    const { modal, saves, fetchMock, photo1, photo2 } = await startHeldDownload();
    const requestCount = fetchMock.mock.calls.length;

    fireEvent.click(within(modal).getByRole('button', { name: 'Отмена' }));

    expect(photo1.wasAborted() && photo2.wasAborted()).toBe(true);
    expect(within(modal).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(downloadPhotosButton(modal)).toBeEnabled();
    expect(screen.getByRole('dialog')).toBe(modal);
    photo1.respond();
    photo2.respond();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(saves).toHaveLength(0);
    expect(fetchMock.mock.calls).toHaveLength(requestCount);
    expect(within(modal).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('stops when the modal is closed and saves nothing', async () => {
    const { modal, saves, fetchMock, photo1, photo2 } = await startHeldDownload();
    const requestCount = fetchMock.mock.calls.length;

    fireEvent.keyDown(modal, { key: 'Escape' });

    expect(photo1.wasAborted() && photo2.wasAborted()).toBe(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(saves).toHaveLength(0);
    expect(fetchMock.mock.calls).toHaveLength(requestCount);
  });
});
