import { withRetries } from './withRetries';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('withRetries', () => {
  it('waits 300 ms and then 1 s between attempts', async () => {
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('first'))
      .mockRejectedValueOnce(new Error('second'))
      .mockResolvedValueOnce('done');

    const result = withRetries(attempt, new AbortController().signal);

    await vi.advanceTimersByTimeAsync(0);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(299);
    expect(attempt).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(attempt).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('done');
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it('rethrows the last error after the third attempt', async () => {
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('down'));

    const result = withRetries(attempt, new AbortController().signal);
    const settled = expect(result).rejects.toThrow('down');
    await vi.runAllTimersAsync();

    await settled;
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it('stops at once when aborted during a backoff', async () => {
    const controller = new AbortController();
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('down'));

    const result = withRetries(attempt, controller.signal);
    const settled = expect(result).rejects.toBe('cancelled');
    await vi.advanceTimersByTimeAsync(100);
    controller.abort('cancelled');
    await vi.runAllTimersAsync();

    await settled;
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
