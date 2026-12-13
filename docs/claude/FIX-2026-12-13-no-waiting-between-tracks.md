# Fix report: no waiting between tracks (stage 2)

Branch `feat/no-waiting-between-tracks`, on top of `fix/radio-always-starts` (`4097aac`). Local only: not pushed, not published.
Scope: P-01, P-02, P-04 and N-06 from `AUDIT-2026-12-13-cold-start-and-full-review.md`, the filler track approved by the owner, and part of P-05.
The owner confirmed on 2026-12-13 that the stage 1 build starts playing in Hub.

## What changed

| Item       | Change                                                                                                                                                                                                                                                                                    | Main files                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Filler     | If the live track is not playable after 3 s, another station track that is already on the node plays, labelled "Meanwhile playing: …". The player joins live at the current position when the live track is ready. Tracks coming up next are used last. The shared timeline is unchanged. | `useFillerTrack.ts`, `fillerTrack.ts` |
| P-01       | While a track plays, the node is asked for the next 3 tracks, one at a time. Works for live radio and playlists. Not while the live track is downloading or the listener has paused.                                                                                                      | `useWarmUpcoming.ts`                  |
| P-02       | An audio or cover request uses the station view already in memory; the view refreshes in the background. JSON reads and all writes still use fresh data.                                                                                                                                  | `collaborationService.ts`             |
| P-04       | Likes load after the first live sound, three at a time. Without sound they load after 20 s, or after 60 s while the station or live track is loading. Like is disabled until the records are known.                                                                                       | `useStartupSettled.ts`, `useLikes.ts` |
| P-05, part | The access document and the team manifests are read directly. The slow status call is used only when a read fails.                                                                                                                                                                        | `collaborationService.ts`             |
| N-06       | A playlist starts when its first track is ready. Unavailable tracks are left out, and a track that fails during playback is skipped (at most 5 in a row).                                                                                                                                 | `playlistAudio.ts`, `AudioEngine.ts`  |

Behaviour to know about: a station playlist with a missing track used to refuse to play. It now plays without that track.

## Browser check

Headless Chrome, 390 x 844, against the owner's node through the local read-only proxy. Times are seconds from opening the page.

**Opening, three alternating runs (40 s each), first `playing` event:**

| Run | Published build | This branch |
| --- | --------------- | ----------- |
| 1   | 6.5             | 9.2         |
| 2   | 11.0            | 3.6         |
| 3   | 18.4            | 2.6         |

The node's response time varied a lot, so treat this as a direction, not a precise gain.

**Live track really missing from the node** (one run): filler audible at 12.9 s, live joined at 29.9 s. The next track, also missing, was then downloaded between 30.6 and 55.7 s, before it was needed.

**Real track changes, both builds open at the same time** (silence from the end of one track to the next `playing` event):

| Change | Published build | This branch |
| ------ | --------------- | ----------- |
| 1      | about 1 s       | 2.2 s       |
| 2      | 14.4 s          | about 2 s   |

In the second change the published build spent 12 s reading station documents before asking for the audio. In the first, the node took 1.5 to 1.7 s for each request of this branch. Both builds used the same node, so the published build also benefited from the tracks this branch had prepared.

The filler and track-change runs were made before the last corrections (direct document reads, Like timer, message next to the title). The opening runs used the final build.

## Checks

- TypeScript, ESLint, Prettier and the production build pass. JS 979 kB (280 kB gzip).
- 1079 tests in 128 files pass, twice in a row, with a 15 s `findBy` timeout and 3 workers. With the default 1 s `findBy` timeout, `qortalOwnerRuntime.test.tsx` fails on this busy computer.
- The unstable test from the stage 1 report ("shows a successful single upload") still fails sometimes, at the same step as on the unmodified code.

## Not verified

- This build in Qortal Hub and on a phone.
- Playlists were tested with unit tests only, not in the browser.

## Next stages

Show the last known station at once on a return visit (P-03), the rest of P-05 to P-08, schedule refresh during a session (U-01), account only when needed (U-04), search (U-06), and splitting long sets when publishing (N-05).
