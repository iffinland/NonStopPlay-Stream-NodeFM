# Fix report: open findings of the 2026-12-02 audit, and npm advisories

Date: 2026-12-14. Branch: `fix/open-audit-findings`, on top of
`feat/everyday-use`. Local only: nothing was pushed, released or published.

Source: [AUDIT-2026-12-02-full-codebase.md](AUDIT-2026-12-02-full-codebase.md).
26 findings were open. 25 are done; B-11 was examined and deliberately not built.

## Dependencies

`npm audit` went from 18 advisories (1 critical, 6 high, 11 moderate) to 0.
Three were in shipped packages: `react-router`, `react-router-dom` (now 7.18.7)
and `music-metadata` (now 11.16.1). The rest were development tools. Every
update stays within the version ranges already in use; no major version changed.

## Findings

| ID   | Result                                                                                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B-08 | Station records are read eight at a time (`readAhead`), then processed in the old order with the old per-record error handling.                                              |
| B-09 | Pages no longer wait for covers. A cover shown in several rows is requested once, at most eight are resolved at a time.                                                      |
| B-10 | **Manage admins** shows the size of each station document and warns from 2 MB. Compaction is described in `docs/QORTAL-COLLABORATORS.md`.                                    |
| B-11 | Not built, see below.                                                                                                                                                        |
| B-12 | The add-tracks panel shows one page of the library and looks up added tracks in a set.                                                                                       |
| B-13 | A station access check is not repeated within 15 s of a good one. Background account checks keep the name lookups. An account change is still noticed at once.               |
| B-14 | Each date format is created once (`utils/dateTimeFormat.ts`).                                                                                                                |
| B-15 | The radio page passes a stable Like list.                                                                                                                                    |
| B-16 | `AudioProvider` no longer renders on every playback tick.                                                                                                                    |
| B-17 | The account and station contexts change only when their content does.                                                                                                        |
| B-18 | The searchable text of a record is built once.                                                                                                                               |
| B-19 | The listener playlist editor filters uploads once.                                                                                                                           |
| B-20 | First step: `schedulePublication.ts`, `AddTracksPanel` and `PlaylistVersionList` are separate modules.                                                                       |
| C-02 | Full or blocked browser storage no longer stops a bulk publication; confirmed tracks are cleared from storage.                                                               |
| C-03 | Likes, submissions and listener playlists are read to the last page. If that fails, the result is marked incomplete.                                                         |
| C-04 | Reads continue with known station data for up to one hour while the node does not answer. Writes and permission checks do not, and a write after such a read needs a reload. |
| C-05 | A declined tip or message says so and can be sent again. Every unclear outcome stays uncertain.                                                                              |
| C-06 | A second station update says which one is still running.                                                                                                                     |
| D-02 | Unused bridge functions, aliases and the unused `qortium/index.ts` are gone. `getCurrentScheduleEvent` stays in the engine, where the equivalence test uses it.              |
| D-03 | `canManage` is required in the station context and used alone.                                                                                                               |
| D-04 | One `utf8ToBase64`, one listener playlist track loader, one time formatter.                                                                                                  |
| D-05 | Comments describe Qortal. The message for bulk import outside Hub no longer mentions Qortium Home.                                                                           |
| D-06 | Tests added for `StationProvider`, `usePublisherOwner`, `RequestShowAdminPanel`, `ScheduleWeekView` and `startupDiagnostics`.                                                |
| E-01 | The background-audio path, which could never run on Qortal, is removed.                                                                                                      |
| E-02 | `qortium/types.ts` had no users left and is removed.                                                                                                                         |
| E-03 | `removeStationResource` replaces `deleteQdnResource` and refuses anything that is not a station record before asking Hub.                                                    |

### Why B-11 was not built

The proposal was to read an uploaded file's length with the browser's audio
element first. For MP3 files with a variable bitrate and no length header,
browsers only estimate it. The radio timeline depends on exact lengths, so a
wrong one would start every later track too early or too late. The change would
also not make the app smaller: bulk import still needs `music-metadata` in the
single file. A smaller start needs code splitting, which is an owner decision
because of the Android WebView constraint.

### Found while adding tests

- The week view drew a program that ends at midnight as a thin line. It now has
  its full length.
- The week view computed day boundaries again for every program. It now does
  that once per day.

### Small visible change

The filters in the playlist editor's add-tracks panel start empty when the
panel is closed and opened again.

## Checks

- 1164 tests in 141 files pass. Type check, ESLint, Prettier and build pass.
- The default test time limit is now 30 s; four page tests exceeded 5 s while
  Hub and Core kept the machine busy, also with the old packages.
- Headless Chrome at phone width, read-only, against the owner's node, one run
  per build: radio, playlists, playlist playback and return to live work. The
  19-track playlist page opened in 0.3 s; the stage 4 build took 18.9 s. The time
  varies with how busy the node is and which covers it already has.
- The bundle is 997.57 kB (287.10 kB compressed); stage 4 was 990.19 kB. The
  growth comes mostly from the updated packages.

Not checked: Qortal Hub, a real phone, and every signed action (tips, messages,
publishing, removing, administrator changes). Those need the owner.
