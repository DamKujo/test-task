import type { QueryClient } from '@tanstack/react-query';
import { upstreamsQuery } from '@/entities/product';
import { fetchBytes, fetchVideoPlaylist, findVideoHost, VideoUnavailableError } from '@/shared/api';
import type { ArticleId } from '@/shared/lib/article';
import type { DownloadTask } from '@/shared/lib/download';
import { transmuxToMp4 } from '@/shared/lib/mp4';

/**
 * Resolves once the browser has had the chance to paint, so UI updated just before is visible
 * during blocking work. `requestAnimationFrame` runs right before a paint, and the timeout queued
 * from it runs after that paint. A visible tab always waits for that frame, however slow. Hidden
 * tabs pause frames and paint nothing, so a hidden tab (or one hidden while waiting) goes on
 * without one.
 */
function afterNextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (document.hidden) {
      setTimeout(resolve);
      return;
    }
    let settled = false;
    const settle = () => {
      if (!settled) {
        settled = true;
        document.removeEventListener('visibilitychange', onVisibilityChange);
        setTimeout(resolve);
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        settle();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    requestAnimationFrame(settle);
  });
}

/**
 * Downloads a Product's Video as `{article}.mp4`: the playlist, then each segment in order (retried twice),
 * then one conversion to MP4. Progress is the share of segments fetched, then unknown while converting.
 */
export function videoDownloadTask(queryClient: QueryClient, article: ArticleId): DownloadTask {
  return {
    async run({ signal, reportProgress }) {
      const upstreams = await queryClient.ensureQueryData(upstreamsQuery);
      const videoHost = findVideoHost(upstreams, article);
      if (videoHost === undefined) {
        throw new VideoUnavailableError(`no Video host serves ${article}`);
      }

      const { segments } = await fetchVideoPlaylist(videoHost, article, signal);
      const segmentBytes: Uint8Array[] = [];
      for (const segment of segments) {
        segmentBytes.push(await fetchBytes(segment.url, signal));
        reportProgress(segmentBytes.length / segments.length);
      }

      reportProgress(null);
      // Converting blocks the main thread, so let the striped bar appear first.
      await afterNextPaint();
      signal.throwIfAborted();
      const durationSeconds = segments.reduce((total, segment) => total + segment.duration, 0);
      return { blob: transmuxToMp4(segmentBytes, durationSeconds), fileName: `${article}.mp4` };
    },

    errorMessage(error) {
      return error instanceof VideoUnavailableError ? 'Видео недоступно' : 'Не удалось скачать видео';
    },
  };
}
