# Audit fixes — 2026-12-02

Fixes for a prioritized subset of
[AUDIT-2026-12-02-full-codebase.md](AUDIT-2026-12-02-full-codebase.md).

- Branch: `fix/audit-2026-12-02` (from `main` at `cc48641`). Not merged; no PR,
  tag, release or QDN publication.
- Scope: A-01, A-02, B-01, B-02, B-03, B-04, B-05, B-06, B-07, C-01, D-01, D-07.
  All other audit findings are out of scope for this run.
- No dependencies were added or changed.
- No release descriptors were touched. Tests do not publish to QDN, send payments
  or post Chat messages.

## Status per finding

| Finding | Status                | Commit(s)            | Files changed                                                                                                                                                                                                                                                                                                    | Tests added or changed                                                                               |
| ------- | --------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| D-01    | Fixed                 | `9fd9a58`            | `src/audio/AudioEngine.ts.bak` (deleted)                                                                                                                                                                                                                                                                         | none; no imports referenced it                                                                       |
| D-07    | Fixed                 | `418a518`            | `CLAUDE.md` (Prettier only)                                                                                                                                                                                                                                                                                      | none                                                                                                 |
| A-02    | Fixed                 | `7c6c2e4`            | `scheduleStore.ts`, `useScheduler.ts`, `SchedulePage.tsx`, `likeStore.ts`, `noticeStore.ts`                                                                                                                                                                                                                      | `scheduleStore.test.ts` (+2), `likeStore.test.ts` (+2), `noticeStore.test.ts` (+1)                   |
| A-01    | Fixed                 | `1324faa`            | `radioTimelineDataStore.ts`, `scheduleStore.ts` (radio loader), `requestShowStore.ts`                                                                                                                                                                                                                            | `radioTimelineData.test.ts`: 3 changed, 4 added                                                      |
| B-01    | Fixed                 | `5c9d810`            | `collaborationService.ts`                                                                                                                                                                                                                                                                                        | `collaborationService.test.ts` (+1)                                                                  |
| B-03    | Fixed                 | `2d9bae1`            | `radioTimelineDataStore.ts`                                                                                                                                                                                                                                                                                      | `radioTimelineData.test.ts` (+2)                                                                     |
| B-04    | Fixed                 | `b637fff`, `4100616` | `likeStore.ts`                                                                                                                                                                                                                                                                                                   | `likeStore.test.ts` (+1, then a type fix to its fixture)                                             |
| B-02    | Fixed, with deviation | `be4226d`            | `collaborationService.ts`                                                                                                                                                                                                                                                                                        | `collaborationService.test.ts` (+2)                                                                  |
| B-05    | Fixed                 | `56f8a57`            | `RadioTimelineEngine.ts`, `useRadioTimeline.ts`                                                                                                                                                                                                                                                                  | new `radioTimelineEquivalence.test.ts` (11), new test-only `support/radioTimelineEngineReference.ts` |
| B-06    | Fixed                 | `7e8207f`            | `useLiveRadioPlayer.ts`, `LiveRadioPlayerProvider.tsx`, `radioPlayerContext.ts`, `player/index.ts`, `useRadioTimeline.ts`, `audioContext.ts`, `audio/index.ts`, `Layout.tsx`, `RadioPage.tsx`, `PlaylistDetailPage.tsx`, `ListenerPlaylistDetailPage.tsx`, `AdminDashboard.tsx`, `LiveRadioLoadingIndicator.tsx` | new `liveRadioContextSplit.test.tsx` (2)                                                             |
| B-07    | Fixed                 | `84677f7`            | `useRadioTimeline.ts`, `useLiveRadioPlayer.ts`, `RadioTimelineEngine.ts`                                                                                                                                                                                                                                         | new `livePlayerRetryStability.test.tsx` (2), new `radioTimelineCandidates.test.tsx` (1)              |
| C-01    | Fixed                 | `98cb71d`            | `src/audio/AudioEngine.ts`                                                                                                                                                                                                                                                                                       | new `audioEnginePlayRejection.test.ts` (5)                                                           |

For each fix that has a regression test (B-01, B-02, B-07 and C-01), I ran the
new tests against the pre-fix source and confirmed they fail there and pass with
the fix.

## What changed, and deviations from the audit's proposals

### A-02: only a confirmed NOT_FOUND counts as removal

- `scheduleStore`, `likeStore` and `noticeStore` now use
  `isConfirmedQdnNotFoundError` instead of their local regexes, which matched any
  message containing "unavailable".
- **Schedule (admin):** a confirmed NOT_FOUND is still a tombstone. Any other
  read error marks the load **incomplete**: the record stays unknown, not
  deleted.
  - New `getScheduleIncomplete()` and `getScheduleUnavailableIdentifiers()`.
  - `useScheduler` exposes `incomplete`.
  - `SchedulePage` shows a `form-error` alert with a **Reload schedule** button.
  - Every schedule write action throws `ScheduleIncompleteError` until a
    complete reload succeeds.
- **Deviation:** the schedule store had no "incomplete" state before, so this
  adds one; the warning reuses the page's existing `form-error` style.
- **Likes:** a confirmed NOT_FOUND is skipped silently. Other errors use the
  existing incomplete diagnostic.
- **Notices:** previously, a "missing" read added an incomplete diagnostic and
  any other read error failed the whole notice load. Now every per-record read
  failure keeps the partial list and marks it incomplete. A confirmed absence
  and a transient error differ only in the diagnostic text.

### A-01: one failing record no longer stops the radio

- **Which versions load:** `selectTimelineVersionIds` loads the default rotation
  version, every playlist event not ended before `now − 15 min`, **and the most
  recently ended playlist event**.
  - **Deviation:** the audit did not mention the last of these. The AutoDJ order
    after a program avoids repeating that program's final track
    (`resolvePreviousScheduledFinalTrackId`).
  - Without that version, a listener who loads now would compute a different
    default-rotation order from listeners who loaded earlier, breaking the
    shared broadcast position.
  - Every later "most recently ended" event had not ended at load time, so it is
    already loaded.
- **Failed versions:** a version that fails to load or validate goes into the
  new `RadioTimelineData.unavailablePlaylistVersionIds`. The engine reports
  `playlist-version-unavailable` (or `no-default-playlist-version`) only when
  that source is on air.
- **Failed tracks:** a track that fails to load or is malformed goes into
  `unavailableTrackIds`, and the player's deterministic fallback skips it.
  - **Deviation from earlier design:** the previous tests deliberately kept
    transient and malformed track reads fatal ("keeps transient … fatal", "keeps
    malformed … fatal"). Those tests were rewritten to the new behavior, as A-01
    requested.
- **Radio-side schedule and Request Show loaders:** a record confirmed
  NOT_FOUND is skipped. **Other read errors stay fatal.** Silently dropping a
  possibly live program would make one listener's broadcast differ from
  everyone else's, so I kept the failure explicit. The existing retry path
  handles it.

### B-01: one materialization for concurrent reads

- `materialize()` now shares one in-flight promise per `station + owner + epoch`,
  mirroring `registryLoad`.
- Writes bump a view generation, so a read that started before a write can be
  neither joined after the write nor written back into the cache with pre-write
  records.
- Measured in the test: 4 concurrent reads went from 4 manifest fetches to 1.

### B-03: parallel startup reads, deterministic results

- Schedule and Request Show discovery run with `Promise.all`.
- Versions and tracks are fetched with `mapWithConcurrency(…, 8)` and then
  assembled in input order. This also fixes a pre-existing non-determinism:
  `unavailableTrackIds` used to be filled in completion order.

### B-04: concurrent like fetches

- Like records are fetched with `mapWithConcurrency(…, 6)`.
- Rows are classified and deduplicated in discovery order first; records and
  diagnostics are then assembled in discovery order.
- The deferral the audit suggested (waiting for the first playable source) was
  **not** done. It was not part of this run's instructions.

### B-02: cheaper station view rebuilds

- **Read TTL:** the view-cache TTL for reads went from 10 s to **60 s**. Writes
  still bypass and invalidate it.
- **Checkpoint:** a verified checkpoint is cached by
  `station + name + identifier + hash`, so it is not fetched or hashed again.
- **Manifest validation:** validated records are reused only while the fetched
  manifest text is **byte-identical**. Any change is validated again. I used a
  full text comparison rather than a short hash, so a collision cannot skip
  validation.
- **Deviation (size check):** the instruction said to skip the `JSON.stringify`
  size measurement "for values that are already strings". The code already never
  stringified strings; the waste was the other way round.
  - Strings now skip the UTF-8 encode when the text is provably under the limit
    (`length × 3 ≤ 16 MiB`).
  - For already-parsed objects, the stringify is still needed to measure size.
    That text is now reused for the checkpoint hash instead of serializing
    twice.
- **Trade-off:** another administrator's edit can take up to 60 s (was 10 s) to
  appear on this device without a reload. Local writes invalidate at once.

### B-05: memoized timeline engine

- Schedule validation, parsing and sorting now happen once per events array
  (WeakMap). The checks, the stable order and the failure messages are
  unchanged.
- Version and occurrence validity, playlist durations and permutations are
  memoized by input identity. Permutations are frozen and capped at 8 seeds per
  track list.
- While the background-upcoming count is 0, `useRadioTimeline` returns one
  stable empty result instead of recomputing it.
- **Equivalence test:** compares the optimized engine with a verbatim copy of
  the previous engine (`src/__tests__/support/radioTimelineEngineReference.ts`,
  test-only). It covers 9 fixtures (default rotation; past, active and future
  programs; a dynamic show; overlap; malformed event; unavailable, mismatched,
  invalid and missing versions; no station), about 600 timestamps each, with
  cold and warm caches.
- The engine stays pure. Its inputs must be treated as immutable, which the data
  store already guarantees.

### B-06: live radio context split by update rate

- **Stable callbacks:** `togglePlayPause` now reads state through a ref, and
  `setVolume`/`toggleMute` use `useCallback`. `useLiveRadioPlayer` and
  `useRadioTimeline` return memoized objects.
- **Two new contexts:** `useLiveRadioControls()` (stable) and
  `useLiveRadioTimelineState()` (timeline plus playback messages, at most one
  change per clock tick). The full `useLiveRadioPlayerContext()` remains for
  compatibility.
- **New `usePlayerStateSelector`** (audio module) subscribes to a single engine
  field.
- **Consumers:**
  - RadioPage reads only the loaded track.
  - PlaylistDetailPage follows progress only in PLAYLIST mode.
  - ListenerPlaylistDetailPage reads 5 fields, none of them progress.
  - AdminDashboard and LiveRadioLoadingIndicator read the timeline state and the
    playback state.
  - **Layout** still follows every tick, because its player bar shows progress.
    That no longer re-renders pages behind `<Outlet>`.

### B-07: stable candidates and a working retry timer

- The engine also caches the repeat-adjusted default-rotation order, so a
  playback order keeps one array identity for the whole source.
- `useRadioTimeline` builds candidates from the stable parts of that order (track
  array, source start, loop index, total duration, data).
- **Retry timer decision: keep the 5 s interval and make it work.**
  - Before, the per-second effect re-runs were the only retry mechanism, and the
    interval never fired.
  - With stable dependencies the first effect no longer re-runs every second, so
    the interval is now the retry mechanism.
  - Fixing this exposed a **latent bug**: the interval effect returned early
    while a resolution was in flight. A resolution started in the same commit
    that later failed therefore got no retry timer, and the radio would never
    retry.
  - The interval is now set up for every live context, and each tick re-checks
    its conditions itself. The new test fails on the old hook (1 resolution
    instead of 2).

### C-01: stale play() rejections no longer cause an error

- Each `play()` is tagged with a load generation. The generation goes up on
  every source change: `load`, playlist track load, `returnToLive` and
  `destroy`. Rejections from an older generation are dropped.
- An `AbortError` on the current source (`pause()` interrupting a pending
  `play()`) is also ignored. The media element's own events report the resulting
  state.
- `NotAllowedError` keeps its `paused` handling, and other failures of the
  current source still set `error`.

## Results before and after

| Check                  | Before (audit, `cc48641`)                                         | After (`98cb71d`, clean `npm ci`)                       |
| ---------------------- | ----------------------------------------------------------------- | ------------------------------------------------------- |
| `npm ci`               | Passed; `esbuild` postinstall blocked by `allowScripts` (warning) | Passed; same warning                                    |
| `npm test`             | 119 files / 993 tests passed                                      | **124 files / 1029 tests passed** (+5 files, +36 tests) |
| `npm run build`        | Passed; JS 965.75 kB (gzip 274.87 kB)                             | Passed; JS 970.43 kB (gzip 276.64 kB), CSS 66.24 kB     |
| `npm run lint`         | Passed                                                            | Passed                                                  |
| `npm run format:check` | **Failed** (`CLAUDE.md`)                                          | Passed                                                  |

`npx tsc -b` also passes. The build adds about 4.7 kB, mostly from the
memoization and context code.

## Runtime ZIP for owner verification

- Path: `/home/iffi/arendus/NodeFM_fix-audit-2026-12-02.zip` (outside the
  repository; not committed).
- Contents: the `dist/` contents with `index.html` at the root, plus `LICENSE`.
  The files are `index.html`, `assets/index-Bb8ghy7O.js`,
  `assets/index-CoEK3Bye.css` and `LICENSE`.
- SHA256:
  `c0b0e57899156a97d579d7d17abfea3e65e2d1fbf7f5d5532a9bbd44aff2c434`

This is a test build for runtime verification only. It is not a release and
does not replace the accepted RC.9 archive.

## Deferred or not done

- **All audit findings outside this run's scope** (B-08 to B-20, C-02 to C-06,
  D-02 to D-06, E-01 to E-03): not done, as instructed.
- **B-04 deferral of the like load** until first playback: not done. Only
  concurrency was requested.
- **CLAUDE.md "Known oddities"** still mentions `src/audio/AudioEngine.ts.bak`,
  which D-01 removed. Fixing that line would change content, and this run was
  limited to formatting CLAUDE.md for D-07, so I left it for the owner.
- **No micro-benchmark** was run for B-02, B-05 or B-06. The improvements are
  shown by call-count and render-count tests, not by timing.

## Needs owner runtime verification

These behaviors cannot be proven by unit tests and need checking in Hub, the
Android WebView or live QDN:

1. **Time to first audio (B-01, B-03, B-04):** cold start on desktop Hub and on
   Android with a real station. Watch bridge traffic with `?debugStartup=1`;
   fewer duplicate `nodefm-team-*` fetches and parallel version and track reads
   are expected.
2. **Station loads even with an unreadable old schedule version (A-01):** a
   station whose schedule references an old or unavailable playlist version
   still starts default rotation. An active program with an unreadable version
   shows "Scheduled playlist version is unavailable" and resumes default rotation
   when the program ends.
3. **Shared broadcast position (A-01):** listeners who started before and after
   a program ended should hear the same track at the same offset.
4. **Admin schedule while QDN is degraded (A-02):** when a schedule record is
   slow or unavailable on the node, the page shows the incomplete warning,
   schedule changes are refused, and **Reload schedule** recovers.
5. **Retry after a temporary failure (B-07):** with an audio resource that is
   briefly unavailable, live radio retries about 5 s after the failure and starts
   playing without user action.
6. **No error flash on quick changes (C-01):** rapid Next/Previous in a playlist
   and live track transitions while buffering, on Android WebView. No transient
   "play() request was interrupted" error should appear.
7. **Collaborator edits (B-02):** an edit made by another administrator on a
   second device appears here within about 60 s, or immediately after Reload. A
   station with a legacy RC.6 checkpoint still loads.
8. **Rendering on low-end Android (B-05, B-06):** while radio plays, pages scroll
   smoothly and the Admin dashboard does not stutter. The player bar progress,
   volume and mute behave as before.
9. **Pages still work after the context split (B-06):** on the playlist and
   listener playlist detail pages, Play/Pause, Next, Previous, Shuffle, Loop,
   seek and Return to Live work. The current-track highlight follows the
   playing track.
