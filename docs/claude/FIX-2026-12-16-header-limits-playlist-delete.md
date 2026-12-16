# 2026-12-16: station name in the header, 500 MiB uploads, deleting playlists

Owner request (2026-12-16, first part of a list):

1. Remove the big "NodeFM & AutoDJ" title from the radio page; show the
   station name next to "NodeFM" at the top left.
2. Raise the 100 MB limit for publishing tracks (admin uploads, listener
   submissions and listener playlist uploads) to 500 MB.
3. A listener's own playlist, opened from Playlists, has no Edit or Delete;
   the admin playlist editor has no way to delete a playlist.
4. A listener playlist page showed "Playlist is unavailable. 4 track(s) could
   not be reconstructed." Delete it if possible.

## Findings

- The 100 MiB value was the bulk-import batch limit
  (`BULK_IMPORT_MAX_TOTAL_BYTES`), which also capped one file. Every upload
  path (Library, Submit Music, the listener playlist editor) uses this
  workspace. Files go to Hub as `Blob`s, not base64.
- Playlist (4) is the listener playlist `iffi vaba mees /
nodefm-listener-playlist-a101c198-…`, version 1 with 6 station tracks; 4 of
  them were later removed from the station (team records marked deleted), so
  their reads fail with `NOT_FOUND` and the page gave up.
- No playlist could be deleted anywhere: only single versions.
- The playlist page printed the station name as "Published by" even for a
  listener's playlist, and every playlist card said "Public station playlist".

## Changes

- Header: `Layout` shows the station name after "NodeFM"
  (`.layout__brand-station`, ellipsis); `PageShell` has `hideTitle`, used by
  the radio page (the h1 stays for screen readers).
- Limit: `BULK_IMPORT_MAX_TOTAL_BYTES` = 500 MiB; messages use
  `BULK_IMPORT_MAX_TOTAL_MIB`.
- Removed tracks: the public and listener playlist detail services keep
  tracks whose read is a confirmed not-found as `removedTrackIds` and return
  the playlist as ready; any other read failure still shows Retry. The page
  says how many tracks are left out and plays the rest.
- Station playlist delete: `deleteStationPlaylist` checks
  `collectPlaylistReferences` (all versions; default rotation, schedule events
  that ended less than 24 h ago or later, recurrences, Request Show
  occurrences, jingle playlist; not its own latest pointer) and then removes
  the playlist and all versions with one `PUBLISH_MULTIPLE` of `remove: true`
  records (one Hub approval). Stations without team data fall back to one
  removal per record. **Delete Playlist** in the admin editor, with a
  confirmation.
- Listener playlist delete: `deleteListenerPlaylist` republishes the PLAYLIST
  record as private with `deletedAt` (QDN keeps records). The listener store
  and the public list skip it; the detail page says it was deleted; RC.11
  hides it too because it is private. **Edit** / **Delete** on the playlist
  page for your own playlist (account and name must match), **Edit in Admin**
  for station playlists when you manage the station, and **Delete** in My
  Playlists (an unpublished draft is only removed from the browser).
- Playlist cards label listener playlists "Listener playlist · name".

## Checks

- `npx vitest run`: 156 files, 1261 tests (new: `playlistDelete`, removed
  tracks in both detail services).
- `npx tsc -b`, `npm run lint`, `npm run format:check`, `git diff --check`,
  `npm run build`: clean.
- Read-only preview against the node: header with the station name; the
  playlist from (4) opens with 2 tracks and "4 tracks were removed from the
  station and are left out", published by iffi vaba mees; the Delete Playlist
  confirmation in the admin editor (not confirmed).
