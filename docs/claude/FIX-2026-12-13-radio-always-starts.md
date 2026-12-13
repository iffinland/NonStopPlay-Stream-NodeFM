# Fix report: live radio starts and recovers by itself (stage 1)

Branch `fix/radio-always-starts`, based on `origin/main` (`ac37c88`). Local only: not pushed, not published.
Scope: N-01 to N-04, U-02 and U-03 from `AUDIT-2026-12-13-cold-start-and-full-review.md`.

## What changed

| Item | Change                                                                                                                                                                                                                               | Main files                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| N-01 | A build is requested again when a download reaches `DOWNLOADED`. Waiting continues while chunks arrive and stops after 15 checks without progress.                                                                                   | `src/qortium/qdn.ts`                      |
| N-02 | No seek while audio loads or buffers. Drift is corrected during playback if the target is buffered. An unbuffered target needs more than 30 s of drift, and 5 minutes since the load or the last such correction.                    | `liveResync.ts`, `useLiveRadioPlayer.ts`  |
| N-03 | Core code 1401 / HTTP 404 alone no longer means "does not exist"; the message decides. A publisher blocked by the node is a separate `BLOCKED` result: not retried, and skipped in Likes, public playlists and listener submissions. | `qdnReadError.ts`, `bridge.ts`            |
| N-04 | `playing` is reported only when the media element plays. After a media error the live track is resolved again after 5, 15, 30, then 60 s, or at once when Play is pressed.                                                           | `AudioEngine.ts`, `useLiveRadioPlayer.ts` |
| U-02 | Failed station and schedule reads are retried after 5, 15, 30, then 60 s.                                                                                                                                                            | `useBackoffRetry.ts`                      |
| U-03 | "Preparing live radio…" and "Downloading the live track… 30%" appear on the Radio page and in the player bar.                                                                                                                        | `livePreparationLabel.ts`, `Layout.tsx`   |

Behaviour to know about: a temporary read failure that was shown as "nothing here" is now shown as an error or as incomplete data. Moderation state that cannot be read is `UNRESOLVED`, no longer `PENDING`.

## Browser check

Headless Chrome, 390 x 844, against the owner's node through a local read-only proxy that injects one fault.
Times are seconds from opening the page to the first `playing` event. The published build was measured for 55 s per fault, the new build for 60 to 65 s.

| Case                                                      | Published build                   | This branch                        |
| --------------------------------------------------------- | --------------------------------- | ---------------------------------- |
| No fault, track already on the node                       | 12.4                              | 7.8                                |
| Every audio request delayed by 4 s                        | never                             | 26.0                               |
| First two audio requests fail                             | never, no message                 | 40.7, with a message               |
| Download stops at `DOWNLOADED` until a build is requested | never                             | 33.5                               |
| Station read fails permanently with 1401                  | "No station configured", no retry | error shown, retried automatically |

These are single runs, and the node load differed between them, so the no-fault difference is not a measured speed-up.
The permanent 1401 case was run before the last corrections (blocked-name handling and resync cooldown).

## Checks

- TypeScript, ESLint, Prettier and the production build pass. JS 974 kB (278 kB gzip).
- 1063 tests pass in 126 files (baseline 1029 in 124). This needed a 15 s `findBy` timeout and 3 workers, because other programs kept the CPU busy. With the default limits, up to 6 tests in two files timed out; tests from the same two files also timed out on the unmodified code.
- `qortalOwnerRuntime.test.tsx` "shows a successful single upload" is unstable under CPU load: 3 of 8 runs failed on the unmodified code and 3 of 8 on this branch, at the same step ("Select Audio File"). Not fixed here.

## Not verified

- Real Qortal Hub and a phone, including background audio.
- A real cold download with the new build; the download case above was simulated.

## Next stages

Play another ready track while the live track downloads, preload the next tracks, reduce Like requests at start, split long sets when publishing, and ask for the account only when needed.
