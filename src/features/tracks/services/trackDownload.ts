/* ============================================================
 * NodeFM Station — Download one track's audio
 *
 * Reads the track's AUDIO resource from the node and hands it to
 * Hub's save dialog (SAVE_FILE). Outside Hub the browser download
 * is used. Nothing is published.
 * ============================================================ */

import { ensureQdnResourceReady, getQdnResourceStreamUrl } from '../../../qortium/qdn';
import { QortalBridgeError, sendBridgeRequest } from '../../../qortium/bridge';
import type { Track } from '../../../types/domain';

const EXTENSIONS: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/aac': 'aac',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/webm': 'webm',
};

/** "Artist - Title.mp3", without characters that file systems refuse. */
export function trackDownloadFileName(
  track: Pick<Track, 'title' | 'artist'>,
  mimeType: string,
): string {
  const base = [track.artist?.trim(), track.title.trim()].filter(Boolean).join(' - ') || 'track';
  const safe = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150);
  const extension = EXTENSIONS[mimeType.split(';')[0].trim().toLowerCase()] ?? 'mp3';
  return `${safe || 'track'}.${extension}`;
}

function browserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Download the audio of one track. Throws a readable error. */
export async function downloadTrackAudio(track: Track): Promise<void> {
  await ensureQdnResourceReady(track.audio);
  const url = await getQdnResourceStreamUrl(track.audio);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The audio could not be read (${response.status}).`);
  const blob = await response.blob();
  const mimeType = blob.type || response.headers.get('content-type') || 'audio/mpeg';
  const fileName = trackDownloadFileName(track, mimeType);

  try {
    await sendBridgeRequest({ action: 'SAVE_FILE', blob, filename: fileName, mimeType });
  } catch (error) {
    // Without Hub there is no bridge: use the browser's own download.
    if (error instanceof QortalBridgeError && error.code.startsWith('BRIDGE_')) {
      browserDownload(blob, fileName);
      return;
    }
    throw error;
  }
}
