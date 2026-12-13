/** Qortal sends the first sound only after the whole file has reached the listener's node. */

const LARGE_AUDIO_BYTES = 25 * 1024 * 1024;

export const LARGE_AUDIO_WARNING =
  'This is a large file. A listener whose node does not have it yet must wait until all of it is downloaded, often several minutes, and hears other station tracks until then. A lower bitrate, such as 128 kbps, makes the wait shorter.';

export function isLargeAudio(sizeBytes: number | undefined): boolean {
  return (sizeBytes ?? 0) > LARGE_AUDIO_BYTES;
}
