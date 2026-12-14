import { parseBlob } from 'music-metadata';
import { describe, expect, it } from 'vitest';
import { extractEmbeddedAudioMetadata } from '../features/bulk-import/services/audioMetadata';
import { readAudioDurationMs } from '../utils/fileAudioDuration';
import { resolvePublishAudioDuration } from '../utils/localAudioDuration';
import { countMp3DurationMs } from '../utils/mp3FrameDuration';

const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

/** A silent MPEG 1 Layer III stereo frame at 44.1 kHz. */
function frame(kbps: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(Math.floor((144_000 * kbps) / 44_100));
  bytes.set([0xff, 0xfb, KBPS.indexOf(kbps) << 4, 0]);
  return bytes;
}
function infoFrame(tag: 'Xing' | 'VBRI', frames: number | null): Uint8Array<ArrayBuffer> {
  const bytes = frame(128);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode(tag), 36);
  if (tag === 'Xing') {
    view.setUint32(40, frames === null ? 0 : 3);
    view.setUint32(44, frames ?? 0);
    view.setUint32(48, 1_000_000);
  }
  return bytes;
}
function repeat(kbps: number, count: number) {
  return Array.from({ length: count }, () => frame(kbps));
}
function mp3(...parts: Uint8Array<ArrayBuffer>[]) {
  return new File(parts, 'song.mp3', { type: 'audio/mpeg' });
}
async function bytesOf(file: Blob) {
  return new Uint8Array(await file.arrayBuffer());
}
const ms = (frames: number) => Math.round((frames * 1152 * 1000) / 44_100);

/** Constant at first, so it looks like a constant bitrate file. */
const quietIntro = () => [...repeat(32, 50), ...repeat(320, 950)];

describe('exact MP3 duration', () => {
  it('counts a headerless variable bitrate file that starts with a quiet intro', async () => {
    const file = mp3(...quietIntro());
    const library = await parseBlob(file, { duration: true });
    expect(library.format.duration! * 1000).toBeGreaterThan(ms(1000) * 5);

    expect(await readAudioDurationMs(file)).toBe(ms(1000));
    expect(await resolvePublishAudioDuration(file)).toBe(ms(1000));
    expect((await extractEmbeddedAudioMetadata(file)).durationMs).toBe(ms(1000));
  });
  it('counts a headerless file whose first frames differ', async () => {
    const file = mp3(frame(32), frame(128), frame(64), ...repeat(192, 500));
    expect(await readAudioDurationMs(file)).toBe(ms(503));
  });
  it('agrees with the parser on a constant bitrate file', async () => {
    const file = mp3(...repeat(128, 400));
    expect(await readAudioDurationMs(file)).toBe(ms(400));
  });
  it('keeps the length stated by a Xing header', async () => {
    const file = mp3(infoFrame('Xing', 300), ...quietIntro());
    expect(countMp3DurationMs(await bytesOf(file))).toBeNull();
    expect(await readAudioDurationMs(file)).toBe(ms(300));
  });
  it.each(['Xing', 'VBRI'] as const)(
    'does not count a %s frame without a usable count as sound',
    async (tag) => {
      const file = mp3(infoFrame(tag, null), ...quietIntro());
      expect(await readAudioDurationMs(file)).toBe(ms(1000));
    },
  );
  it('skips tags at both ends and damaged bytes between frames', async () => {
    const id3v2 = new Uint8Array(10 + 300).fill(0xff);
    id3v2.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 2, 44]);
    const id3v1 = new Uint8Array(128);
    id3v1.set(new TextEncoder().encode('TAG'));
    const file = mp3(
      id3v2,
      ...repeat(32, 50),
      new Uint8Array(77).fill(0xff),
      ...repeat(320, 200),
      id3v1,
    );
    expect(countMp3DurationMs(await bytesOf(file))).toBe(ms(250));
  });
  it('does not count data that is not MP3', () => {
    expect(countMp3DurationMs(new Uint8Array(0))).toBeNull();
    expect(countMp3DurationMs(new Uint8Array(5000).fill(0xff))).toBeNull();
    expect(countMp3DurationMs(new TextEncoder().encode('ID3 but not a tag'))).toBeNull();
  });
});
