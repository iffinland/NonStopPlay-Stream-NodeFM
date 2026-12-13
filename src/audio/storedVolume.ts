/** The listener's volume, kept between visits. Mute is not kept: a silent start looks broken. */

const STORAGE_KEY = 'nodefm.volume';

export function readStoredVolume(): number | null {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    const volume = text ? Number(text) : NaN;
    return volume > 0 && volume <= 1 ? volume : null;
  } catch {
    return null;
  }
}

export function storeVolume(volume: number): void {
  if (volume <= 0) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(volume));
  } catch {
    // Storage is blocked; the volume lasts for this visit.
  }
}
