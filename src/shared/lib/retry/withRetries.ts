/** Waits after the 1st and 2nd failed attempt: 3 attempts in all. */
export const RETRY_DELAYS_MS: readonly number[] = [300, 1000];

/**
 * Runs `attempt` until it succeeds. After a failure it waits the next delay and tries again, so
 * it makes `delaysMs.length + 1` attempts before rethrowing the last error. An abort, during an
 * attempt or a wait, ends it at once and is never retried.
 */
export async function withRetries<T>(
  attempt: () => Promise<T>,
  signal: AbortSignal,
  delaysMs: readonly number[] = RETRY_DELAYS_MS,
): Promise<T> {
  for (let attemptIndex = 0; ; attemptIndex++) {
    try {
      return await attempt();
    } catch (error) {
      const delay = delaysMs[attemptIndex];
      if (signal.aborted || delay === undefined) {
        throw error;
      }
      await wait(delay, signal);
    }
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
