import { useEffect, useRef, useState } from 'react';
import { saveFile } from './saveFile';

export interface DownloadControls {
  readonly signal: AbortSignal;
  /** The share done, from 0 to 1, or `null` for a step whose progress is unknown. */
  reportProgress(share: number | null): void;
}

export interface DownloadedFile {
  readonly blob: Blob;
  readonly fileName: string;
}

/** One kind of download (Photo ZIP, Video): how to produce the file and how to word a failure. */
export interface DownloadTask {
  run(controls: DownloadControls): Promise<DownloadedFile>;
  errorMessage(error: unknown): string;
}

type DownloadState =
  | { readonly status: 'idle'; readonly error: string | null }
  | { readonly status: 'running'; readonly progress: number | null };

const IDLE: DownloadState = { status: 'idle', error: null };

/**
 * Runs one download at a time. A finished file goes to the browser's save dialog; cancelling or
 * unmounting aborts the running one, and nothing is saved.
 */
export function useDownload() {
  const [state, setState] = useState<DownloadState>(IDLE);
  const controllerRef = useRef<AbortController | null>(null);

  // Clearing the controller too makes a download that has already fetched its file non-current,
  // so it can neither save the file nor update state after unmount.
  useEffect(
    () => () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    },
    [],
  );

  async function start(task: DownloadTask) {
    if (controllerRef.current) {
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    // A cancelled download may settle later; it must not touch the state any more.
    const isCurrent = () => controllerRef.current === controller;
    setState({ status: 'running', progress: 0 });

    try {
      const file = await task.run({
        signal: controller.signal,
        reportProgress: (progress) => {
          if (isCurrent()) {
            setState({ status: 'running', progress });
          }
        },
      });
      if (isCurrent()) {
        saveFile(file.blob, file.fileName);
        setState(IDLE);
      }
    } catch (error) {
      if (isCurrent()) {
        setState({ status: 'idle', error: task.errorMessage(error) });
      }
    } finally {
      if (isCurrent()) {
        controllerRef.current = null;
      }
    }
  }

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState(IDLE);
  }

  return {
    isRunning: state.status === 'running',
    progress: state.status === 'running' ? state.progress : null,
    error: state.status === 'idle' ? state.error : null,
    start,
    cancel,
  };
}
