import { isValidDurationMs } from './duration';
import { readAudioDurationMs } from './fileAudioDuration';

const MAX_BYTES = 64 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 60_000;

export interface QdnAudioDuration {
  durationMs: number;
  /** The browser's value; it can be wrong for variable bitrate MP3 files. */
  estimated: boolean;
}

function nativeDuration(url: string, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    let settled = false;
    const finish = (ms?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      audio.onloadedmetadata = audio.ondurationchange = audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      if (ms && isValidDurationMs(ms)) resolve(ms);
      else reject(new Error('Audio duration is unavailable.'));
    };
    const abort = () => finish();
    const inspect = () => {
      const ms = Math.round(audio.duration * 1000);
      if (isValidDurationMs(ms)) finish(ms);
    };
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => finish(), 15000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = inspect;
    audio.ondurationchange = inspect;
    audio.onerror = () => finish();
    if (signal.aborted) return abort();
    audio.src = url;
    audio.load();
  });
}

async function measuredDuration(url: string, signal: AbortSignal): Promise<number> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (
      !response.ok ||
      !response.body ||
      Number(response.headers.get('content-length')) > MAX_BYTES
    )
      throw new Error('Media bytes are unavailable for duration detection.');
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > MAX_BYTES) throw new Error('The resource is too large to measure.');
        chunks.push(new Uint8Array(next.value));
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    const ms = await readAudioDurationMs(new Blob(chunks));
    if (ms === null) throw new Error('Audio duration is unavailable.');
    return ms;
  } finally {
    controller.abort();
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

/**
 * Measures the actual media bytes. The browser's own value is only used, and
 * marked as estimated, when the bytes are too large, too slow or unreadable.
 */
export async function resolveQdnAudioDuration(
  url: string,
  signal: AbortSignal,
): Promise<QdnAudioDuration> {
  if (signal.aborted) throw new Error('Duration check cancelled.');
  try {
    return { durationMs: await measuredDuration(url, signal), estimated: false };
  } catch {
    if (signal.aborted) throw new Error('Duration check cancelled.');
  }
  return { durationMs: await nativeDuration(url, signal), estimated: true };
}
