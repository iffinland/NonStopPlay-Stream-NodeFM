# Fixes before the common release, 2026-12-14

Branch `fix/before-release`, code commit `9760ec0`, on top of
`fix/exact-track-duration`. Local only: nothing was pushed or published.

## What changed

| Problem                                                                                                                                                                                                                                      | Change                                                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A station change republishes the author's whole document from the last one the node returned. After reopening the app, the next change could erase the previous one. Reproduced in a test with the old behaviour: the first change was lost. | The browser remembers the revisions of the last change for up to two hours. Until the node shows them, the next change by the same account is refused before Hub is asked. This also covers the administrator list. |
| A scheduled program without a usable lineup (for example a Request Show whose lineup was never published) left the radio without anything to play.                                                                                           | The default rotation continues. The dashboard warns about Request Shows without a lineup.                                                                                                                           |
| The order of a playlist was ignored on air without saying so.                                                                                                                                                                                | Scheduled and recurring programs have **Playback order**: shuffled (default) or as listed. The editor says that the default rotation is always shuffled.                                                            |
| A track could be removed without knowing that it is on air.                                                                                                                                                                                  | **Remove** first lists the default rotation, upcoming programs and playlists that use it.                                                                                                                           |
| A new playlist version had to be selected again in Station settings.                                                                                                                                                                         | **Put on Air** in the playlist editor.                                                                                                                                                                              |
| Message and Tip were shown when the station had disabled them.                                                                                                                                                                               | They are hidden.                                                                                                                                                                                                    |
| README and guides described only RC.9.                                                                                                                                                                                                       | Updated.                                                                                                                                                                                                            |

## Design notes

- The marker in the browser holds revision numbers only. Other QDN apps on the
  same node may share that storage, so station data from it must never be
  published. A false marker can only delay changes, for at most two hours.
- `playbackOrder` is an optional field of the schedule source. Existing programs
  stay shuffled. An older app version ignores the field and shuffles, so
  listeners must reopen the app after the release to hear the listed order.
- The fallback deliberately changes the engine, so the two scenarios about an
  unusable version left the equivalence test and have their own tests.

## Limits

- The protection works per browser. If one account changes the station on a
  second device before the first change is visible there, the first change can
  still be lost.
- If a publication ends with an unknown outcome, no marker is written.

## Checks

- 1190 tests in 143 files, type check, ESLint, Prettier and the build pass.
- Headless Chrome, phone width, read-only, one run against the owner's node:
  the station loaded, and another track played while the live one downloaded.
- Not checked: Hub, a real phone, the admin pages in a browser, and every signed
  action.
