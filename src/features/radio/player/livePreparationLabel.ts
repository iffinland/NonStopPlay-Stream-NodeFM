import type { LivePreparation } from './useLiveRadioPlayer';

/** Listener-facing text for the time between the live schedule and audible sound. */
export function livePreparationLabel(preparation: LivePreparation): string {
  const { localChunkCount, totalChunkCount } = preparation;
  if (
    localChunkCount !== undefined &&
    totalChunkCount !== undefined &&
    totalChunkCount > 0 &&
    localChunkCount < totalChunkCount
  ) {
    const percent = Math.floor((localChunkCount / totalChunkCount) * 100);
    return `Downloading the live track… ${percent}%`;
  }

  return 'Preparing live radio…';
}
