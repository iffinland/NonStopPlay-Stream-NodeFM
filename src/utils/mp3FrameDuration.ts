/* ============================================================
 * NodeFM Station — MP3 Duration by Counting Frames
 *
 * An MP3 without a frame count in its header can only be measured
 * by walking every frame. Browsers estimate it from the bitrate,
 * and music-metadata assumes a constant bitrate when the first
 * frames look alike (a quiet intro is enough). Both are wrong for
 * variable bitrate files, and a wrong length shifts the station
 * timeline.
 * ============================================================ */

const BITRATES_MPEG1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_MPEG2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES = [44100, 48000, 32000];
const MIN_FRAMES = 4;
const XING_FRAMES_FLAG = 1;

interface Frame {
  length: number;
  samples: number;
  sampleRate: number;
  mpeg1: boolean;
  mono: boolean;
}

/** Reads a Layer III frame header; null when the bytes are not one. */
function frameAt(bytes: Uint8Array, at: number): Frame | null {
  if (at + 4 > bytes.length || bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return null;

  const version = (bytes[at + 1] >> 3) & 3; // 3 = MPEG 1, 2 = MPEG 2, 0 = MPEG 2.5
  const layer = (bytes[at + 1] >> 1) & 3; // 1 = Layer III
  const bitrateIndex = bytes[at + 2] >> 4;
  const rateIndex = (bytes[at + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || rateIndex === 3) return null;
  if (bitrateIndex === 0 || bitrateIndex === 15) return null;

  const mpeg1 = version === 3;
  const sampleRate = SAMPLE_RATES[rateIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4);
  const samples = mpeg1 ? 1152 : 576;
  const bitrate = (mpeg1 ? BITRATES_MPEG1 : BITRATES_MPEG2)[bitrateIndex] * 1000;
  const padding = (bytes[at + 2] >> 1) & 1;

  return {
    length: Math.floor(((samples / 8) * bitrate) / sampleRate) + padding,
    samples,
    sampleRate,
    mpeg1,
    mono: bytes[at + 3] >> 6 === 3,
  };
}

function sameStream(a: Frame, b: Frame | null): boolean {
  return b !== null && a.mpeg1 === b.mpeg1 && a.sampleRate === b.sampleRate;
}

/** First position from `from` where three matching frames follow each other. */
function findFrames(bytes: Uint8Array, from: number, stream: Frame | null): number {
  for (let at = from; at + 4 <= bytes.length; at++) {
    const first = frameAt(bytes, at);
    if (!first || (stream && !sameStream(stream, first))) continue;
    const second = frameAt(bytes, at + first.length);
    if (!second || !sameStream(first, second)) continue;
    if (sameStream(first, frameAt(bytes, at + first.length + second.length))) return at;
  }
  return -1;
}

function skipId3v2(bytes: Uint8Array): number {
  let at = 0;
  while (bytes[at] === 0x49 && bytes[at + 1] === 0x44 && bytes[at + 2] === 0x33) {
    const size =
      ((bytes[at + 6] & 0x7f) << 21) |
      ((bytes[at + 7] & 0x7f) << 14) |
      ((bytes[at + 8] & 0x7f) << 7) |
      (bytes[at + 9] & 0x7f);
    at += 10 + size + (bytes[at + 5] & 0x10 ? 10 : 0);
  }
  return at;
}

function textAt(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

/** An information frame carries no sound, and may already state the frame count. */
function infoFrame(bytes: Uint8Array, at: number, frame: Frame): 'none' | 'counted' | 'uncounted' {
  const sideInfo = frame.mpeg1 ? (frame.mono ? 17 : 32) : frame.mono ? 9 : 17;
  const xing = at + 4 + sideInfo;
  if (['Xing', 'Info'].includes(textAt(bytes, xing))) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const hasCount = (view.getUint32(xing + 4) & XING_FRAMES_FLAG) !== 0;
    return hasCount && view.getUint32(xing + 8) > 0 ? 'counted' : 'uncounted';
  }
  return textAt(bytes, at + 36) === 'VBRI' ? 'uncounted' : 'none';
}

/**
 * Duration in milliseconds of an MP3 whose header does not state it.
 * Null when the header does, or when the bytes are not a countable MP3.
 */
export function countMp3DurationMs(bytes: Uint8Array): number | null {
  const audioStart = skipId3v2(bytes);
  let at = findFrames(bytes, audioStart, null);
  const stream = at < 0 ? null : frameAt(bytes, at);
  if (!stream) return null;

  const info = infoFrame(bytes, at, stream);
  if (info === 'counted') return null;
  if (info === 'uncounted') at += stream.length;

  let frames = 0;
  let counted = 0;
  while (at >= 0 && at < bytes.length) {
    const frame = frameAt(bytes, at);
    if (frame && sameStream(stream, frame)) {
      if (at + frame.length > bytes.length) break;
      frames += 1;
      counted += frame.length;
      at += frame.length;
    } else {
      at = findFrames(bytes, at + 1, stream);
    }
  }

  // Mostly unreadable data means this was not really an MP3 stream.
  if (frames < MIN_FRAMES || counted * 2 < bytes.length - audioStart) return null;
  return Math.round((frames * stream.samples * 1000) / stream.sampleRate);
}
