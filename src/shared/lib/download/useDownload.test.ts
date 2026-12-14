import { act, renderHook } from '@testing-library/react';
import { saveFile } from './saveFile';
import { useDownload, type DownloadedFile } from './useDownload';

vi.mock('./saveFile', () => ({ saveFile: vi.fn() }));

describe('useDownload', () => {
  it('saves nothing when unmounted, even if the task finishes anyway', async () => {
    let finish: (file: DownloadedFile) => void = () => {};
    let taskSignal: AbortSignal | undefined;
    const { result, unmount } = renderHook(() => useDownload());

    act(() => {
      void result.current.start({
        run: ({ signal }) => {
          taskSignal = signal;
          // A task that ignores the abort and still hands back a file.
          return new Promise((resolve) => (finish = resolve));
        },
        errorMessage: () => 'failed',
      });
    });
    unmount();
    await act(async () => finish({ blob: new Blob(['x']), fileName: 'late.zip' }));

    expect(taskSignal?.aborted).toBe(true);
    expect(saveFile).not.toHaveBeenCalled();
  });
});
