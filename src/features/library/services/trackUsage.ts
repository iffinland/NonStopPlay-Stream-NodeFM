/* ============================================================
 * NodeFM Station — Track Usage
 *
 * Where a library track is still used, so an administrator knows what
 * changes before removing it.
 * ============================================================ */

import type {
  DynamicProgramOccurrence,
  Playlist,
  PlaylistVersion,
  ScheduleEvent,
  Station,
} from '../../../types/domain';

export function findTrackUsage(args: {
  trackId: string;
  station: Station | null;
  playlists: readonly Playlist[];
  getVersions: (playlistId: string) => readonly PlaylistVersion[];
  scheduleEvents: readonly ScheduleEvent[];
  occurrences: readonly DynamicProgramOccurrence[];
  nowUtcMs: number;
}): string[] {
  const { trackId, station } = args;
  const versionsWithTrack = new Set<string>();
  const usage = new Set<string>();

  for (const playlist of args.playlists) {
    for (const version of args.getVersions(playlist.playlistId)) {
      if (version.tracks.some((track) => track.trackId === trackId))
        versionsWithTrack.add(version.versionId);
    }
  }

  if (station && versionsWithTrack.has(station.defaultRotationPlaylistVersionId))
    usage.add('Default rotation, on air whenever no program is scheduled');

  if (station?.jingles?.tracks.some((track) => track.trackId === trackId))
    usage.add('Station jingles, played between the songs');

  for (const event of args.scheduleEvents) {
    if (Date.parse(event.endUtc) <= args.nowUtcMs) continue;
    const isUsed =
      event.source.type === 'playlist'
        ? versionsWithTrack.has(event.source.playlistVersionId)
        : args.occurrences.some(
            (occurrence) =>
              occurrence.scheduleEventId === event.eventId &&
              occurrence.tracks.some((track) => track.trackId === trackId),
          );
    // A recurring program has one event per day; its title is listed once.
    if (isUsed) usage.add(`Scheduled program: ${event.title?.trim() || 'Scheduled program'}`);
  }

  for (const playlist of args.playlists) {
    if (versionsWithTrack.has(playlist.latestVersionId)) usage.add(`Playlist: ${playlist.title}`);
  }

  return [...usage];
}
