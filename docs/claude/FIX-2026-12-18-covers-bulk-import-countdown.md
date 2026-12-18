# 2026-12-18: playlist covers, Bulk Import clean-up, limits, countdown text

Owner request (2026-12-18):

1. Remove the station name ("NodeFM & AutoDJ") from the header; it repeats
   the app name.
2. Playlists show the default cover. Show a cover of one of the playlist's
   tracks instead, and let station and listener playlists have their own
   optional cover. Order: own cover → a track cover → default cover.
3. After a successful Bulk Import the modal still lists the published rows;
   reopened, they say "Audio file needs re-selection / The original file is
   gone" and must be removed by hand. Empty it after a successful publish.
4. 500 MB is the limit for one file; a Bulk Import batch may hold 2 GB.
5. Upcoming Schedule: replace "Starts in" with "Time remaining to start show"
   and add H / min units, because the clock format confused people.

## Changes

- Header: the `.layout__brand-station` span from 2026-12-16 is gone; the
  header shows only "NodeFM". The radio page keeps its hidden title.
- Limits (`bulk-import/limits.ts`): `BULK_IMPORT_MAX_FILE_BYTES` = 500 MiB is
  checked per file when it is added ("File exceeds the 500 MiB limit for one
  file."); `BULK_IMPORT_MAX_TOTAL_BYTES` = 2 GiB is the batch total shown in
  the meter and the blocker. `formatSize` prints MiB or GiB. The 2 GiB total is
  NodeFM's own limit, as requested; Qortal Core's own size limit applies to
  each resource separately.
- Bulk Import clean-up: `pruneCompletedBulkImportRows` (selectors) drops rows
  whose publication journal is complete for the current content. After a
  successful publish the workspace removes those rows, their in-memory files,
  cover previews and stored metadata documents. The same pruning runs when a
  stored batch is loaded, so batches saved by the older build are cleaned too.
  Unselected rows and rows that did not finish stay.
- Countdown: `formatTimeUntil` returns "1 H 24 min" (or "6 min" under an
  hour); the row reads "Time remaining to start show: 1 H 24 min · 80 min".
- Playlist covers (`playlists/services/playlistCoverService.ts`):
  - `getOwnPlaylistCover` accepts only a valid `QdnResourceRef`.
  - `pickTrackCover` takes the first track of a version with a cover from
    tracks already loaded (admin library, listener editor).
  - `findPlaylistTrackCover` reads at most six version tracks one by one for a
    card, skips unreadable or removed ones, stops at the first cover and caches
    the answer per version for the session.
  - `publishPlaylistCover` publishes the IMAGE (`nodefm-cover-<id>`, 2 MB
    maximum, same builder as track covers) and the playlist record in one
    `PUBLISH_MULTIPLE`; the playlist changes only if Hub confirms both.
    Removing the own cover republishes only the record.
  - `setStationPlaylistCover` (station store, `usePlaylists().setPlaylistCover`)
    and `setListenerPlaylistCover` (listener store) apply it.
  - `PlaylistCoverImage` shows own → track → default; `PlaylistCoverField`
    (Choose cover / Save cover / Remove own cover) is in **Edit Info** of the
    admin playlist editor and of the listener playlist editor. A listener
    playlist must be published once before it can get a cover.
  - Shown on: admin playlist list and editor header, the public Playlists page
    (`PublicPlaylist.versionTracks`, `loadPublicPlaylistTrack`), My Playlists,
    and the playlist page (playing track → own cover → first track cover).
  - Editing title, description or visibility keeps the cover; a new version
    keeps it too (the record is spread from the existing playlist).

## Checks

- Tests: `playlistCover.test.ts` (7), `pruneCompletedBulkImportRows` incl. a
  reload round trip (4), countdown texts (`listenerTime`,
  `upcomingScheduleCountdown`), limits test renamed to 2 GiB per batch.
- Full suite 157 files / 1272 tests, `tsc -b`, `eslint`, `prettier --check`,
  `git diff --check`, `vite build`: all pass.
- Read-only preview against the node (writes blocked): the header shows only
  "NodeFM"; Upcoming Schedule reads "Time remaining to start show: 1 H 25 min
  · 80 min"; all five public playlists and all eight admin playlists show a
  track cover; Edit Info shows the cover field with the track-cover preview.
- Not checked here: publishing a cover and a Bulk Import publish need Hub;
  they are in the owner's Hub test list.
