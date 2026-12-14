import { parseBlob } from 'music-metadata';
import type { IFormat } from 'music-metadata';
import { isValidDurationMs } from './duration';
import { countMp3DurationMs } from './mp3FrameDuration';

function toMs(seconds: number | undefined): number | null {
  const ms = Math.round((seconds ?? 0) * 1000);
  return isValidDurationMs(ms) ? ms : null;
}

/**
 * Exact duration of a file that music-metadata has already parsed.
 * MP3 frames are counted when the header does not state the length.
 */
export async function exactDurationMs(
  file: Blob,
  format: Pick<IFormat, 'container' | 'duration'>,
): Promise<number | null> {
  if (format.container === 'MPEG') {
    const counted = countMp3DurationMs(new Uint8Array(await file.arrayBuffer()));
    if (counted !== null) return counted;
  }
  const stated = toMs(format.duration);
  if (stated !== null) return stated;

  const parsed = await parseBlob(file, { duration: true, skipCovers: true });
  return toMs(parsed.format.duration);
}

/** Exact duration read from the bytes of an audio file. */
export async function readAudioDurationMs(file: Blob): Promise<number | null> {
  const parsed = await parseBlob(file, { skipCovers: true });
  return exactDurationMs(file, parsed.format);
}
