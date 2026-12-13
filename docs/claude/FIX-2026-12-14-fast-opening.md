# Fix report: fast opening (stage 3)

Branch `feat/fast-opening`, on top of `feat/no-waiting-between-tracks` (`462b8a5`). Local only: not pushed, not published.
Scope: P-03, P-05, P-07 and P-08 from `AUDIT-2026-12-13-cold-start-and-full-review.md`.
The owner confirmed on 2026-12-13 that the stage 2 build works in Hub.

## What changed

| Item       | Change                                                                                                                                                                                                                                                                     | Main files                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| P-03       | The last complete radio data is stored in `localStorage`. A returning listener sees and hears the station from it while fresh data loads. If the live track is the same, it keeps playing without a reload; if the station has changed, the player follows the fresh data. | `stationSnapshot.ts`, `useRadioTimeline.ts`                             |
| P-05       | Reads that do not depend on each other run at the same time: name ownership with the access document and manifests, old-resource searches with the manifests, the station owner check with the station data, and the audio URL with the readiness check.                   | `collaborationService.ts`, `stationStore.ts`, `resolveTrackPlayback.ts` |
| P-07, part | `index.html` shows "NodeFM is loading…" until the application has started.                                                                                                                                                                                                 | `index.html`                                                            |
| P-08       | The cover of the current track gets its URL at once. A failed image shows the placeholder and is tried again after 5, 15 and 45 s. List covers still wait until they are local, so they cannot block audio; their URLs are remembered during the session.                  | `CoverImage.tsx`, `resolveTrackPlayback.ts`                             |

## Snapshot rules

- Valid for 7 days, at most 2 million characters, one per publisher name.
- Used only for the radio timeline, and only until the first fresh load of the session. Ownership, administration, messages and tips use verified data from the node.
- Every record read back is validated, because other QDN apps on the same node may share this storage. A damaged snapshot is ignored. A well-formed but altered one could show other titles or play other audio until fresh data arrives.
- It also stores which Qortal name really holds each media file. Without that, the audio would still wait for the station documents.
- If the schedule changed since the last visit, the old program can be heard for a few seconds before the switch.

## Not done, with reason

- **P-06** (load the current tracks' metadata first): the trace shows only 5 such requests, about 0.2 s in total. No useful gain.
- **`music-metadata` in a separate file** (P-07): `vite.config.ts` deliberately keeps one script file, because an Android WebView may fail to load a second one. Changing that needs an owner decision.

## Browser check

Headless Chrome, 390 x 844, against the owner's node through the local read-only proxy. Times are seconds from opening the page to the track title / first `playing` event. Visits 2 and 3 reuse the browser profile.

**Normal node:**

| Visit | Published build | Stage 2   | This branch |
| ----- | --------------- | --------- | ----------- |
| 1     | 2.9 / 4.6       | 1.7 / 2.6 | 1.5 / 2.4   |
| 2     | 1.8 / 2.1       | 1.5 / 2.5 | 0.9 / 1.7   |
| 3     | 1.9 / 2.7       | 1.7 / 2.6 | 1.0 / 1.9   |

**Slow node** (station documents and name lookups answer 5 s late; each run watched for 32 s):

| Visit | Published build | Stage 2         | This branch |
| ----- | --------------- | --------------- | ----------- |
| 1     | nothing in 32 s | nothing in 32 s | 11.5 / 14.7 |
| 2     | nothing in 32 s | nothing in 32 s | 0.8 / 3.3   |

The normal-node runs were made before the owner check was moved to run in parallel; the slow-node runs of this branch used the final build. Each cell is one run. Live audio was already on the node in these runs.

## Checks

- TypeScript, ESLint, Prettier and the production build pass. JS 982 kB (281 kB gzip).
- 1098 tests in 130 files pass, twice in a row, with a 15 s `findBy` timeout and 3 workers.

## Not verified

- This build in Qortal Hub and on a phone. In particular, whether Hub keeps `localStorage` between visits; if not, every visit behaves like a first visit.

## Next stage

Schedule refresh during a session (U-01), account only when needed (U-04), the phone layout (U-05), search (U-06), volume and media controls (U-07), clock check (U-08), and splitting long sets when publishing (N-05).
