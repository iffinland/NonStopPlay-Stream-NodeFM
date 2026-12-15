# 2026-12-15: Add Tracks finds new tracks; Newest first; Published Versions row

Owner request (2026-12-15): adding tracks to a playlist means paging through the
whole library to find what is new (hundreds now, thousands later). Owner chose
the in-editor solution (A): hide tracks already in the playlist, a "recently
added" filter and adding all shown tracks at once; fix "Newest first", which
looked alphabetical; fix the broken Published Versions row
("v4CURRENTDEFAULT ROTATION83 tracks6:14:04…").

## Causes

- **Newest first.** Sorting used `track.createdAt`. A bulk import gives every
  track of a batch the batch time, so inside one batch the title decided.
- **Published Versions.** `__main`, `__actions` and `__version-badge` had no
  CSS at all; a leftover `span:last-child { margin-left: auto }` rule also
  pushed nested spans around. Broken in both themes since before RC.11.

## Changes

- `libraryService` keeps, per track, the time its record reached the station:
  `created` of the QDN search result (team records carry it per resource) and
  `Date.now()` for tracks added in this session. `getTrackAddedAtMs` falls back
  to `createdAt`.
- `filterAndSortTracks` and `useTrackFiltering` take an `addedAt` function and
  an initial sort. Newest sorts by that time, then the track stored later,
  then title. Library, Add Tracks and My Playlists use it.
- `AddTracksPanel`: "Hide tracks already in this playlist" (on by default),
  "Added to station" (Any time, Since vN with its date, Last 24 hours / 7 days
  / 30 days), a count of tracks not in the playlist, and **Add all N** with a
  confirmation; starts sorted Newest first. Pure helpers in
  `src/features/playlists/addTracksFilter.ts`. The editor adds the tracks to
  the draft in one update (`handleAddTracks`), skipping duplicates.
- CSS for the version rows: details wrap on one line, references below, badge
  pills, buttons on the right.

## Checks

- `npx vitest run`: 155 files, 1254 tests (new: `libraryAddedAt`, Add Tracks
  hide/add all/since version/newest).
- `npx tsc -b`, `npm run lint`, `npm run format:check`, `git diff --check`,
  `npm run build`: clean.
- Read-only preview against the node: playlist editor in dark and light. With
  the live data Newest first lists the 15.12 20:39 import first (its tracks
  were imported in artist order, so that batch reads Z→A), then 20:28, 20:07.
