# Stage 4: everyday use (2026-12-14)

Branch `feat/everyday-use`, on top of `feat/fast-opening` (`9bda2d2`). Local only: nothing was
pushed, released or published. Findings refer to
`AUDIT-2026-12-13-cold-start-and-full-review.md`.

## What changed

| ID   | Change                                                                                                                                                                                                                                                                                                                                                                |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U-01 | An open app checks the station, schedule and Request Shows every 5 minutes. Later programs are adopted at once. If the change affects what is on air now, the current track finishes first (at most 10 minutes). A track that stays on air is not reloaded. Checks pause on the admin pages, so a form never changes under its editor.                                |
| U-04 | Opening the app no longer asks for the Hub account. It is asked for by Like, My Playlists, Submit Music, a message, a tip, an admin address or the Connect button. A refusal is not followed by another automatic question; those pages show a Connect button. A Like pressed without an account is published after connecting, and never takes back an earlier Like. |
| U-05 | On a phone the cover stands beside the title, Like stays visible, and Details, Message, Tip and Share are behind "More".                                                                                                                                                                                                                                              |
| U-06 | "Add from QDN" searches each word separately, joins and ranks the results, filters by Q-Music, EarBump or EnjoyMusic, hides deleted songs and shows pages.                                                                                                                                                                                                            |
| U-07 | The volume is remembered (mute is not). The system media controls show title, artist and cover, with Play/Pause, and Next/Previous in playlists.                                                                                                                                                                                                                      |
| U-08 | The device clock is compared with the node's `/utils/timestamp`. A difference above 5 s is corrected for the broadcast position. Without an answer the device clock is used.                                                                                                                                                                                          |
| N-05 | Only a warning above 25 MB, in Upload Audio and Add from QDN. Splitting was **not** built; see below.                                                                                                                                                                                                                                                                 |

## Behaviour to know about

- The station owner must press Connect (or open an admin address) before Admin appears.
- Edited metadata of a track that is already loaded appears at the next opening, not within 5 minutes.
- The search is still for station administrators only. Listener playlists can hold only library
  tracks and the listener's own uploads.

## Why long sets are not split yet

The audit said that the timeline already supports consecutive parts. That was wrong:

- Both the default rotation and scheduled playlists are played in a shuffled order
  (`playbackPermutation.ts`). The parts of a set would play in random order.
- A track change currently takes about 1-2 s, so every part boundary would be an audible gap.
- Every part needs its own audio and metadata resource, so a set of 23 parts means 46 published
  resources instead of 2.

Splitting therefore needs a new field in the published playlist format that keeps parts together,
and gapless playback. Since stage 2, a long set that is still downloading no longer silences the
radio, because another station track plays meanwhile.

## Checks

- 1125 tests in 134 files pass; TypeScript, ESLint, Prettier and the build pass. New tests cover
  schedule updates, the account flow, Like after connecting, search, clock, volume and media controls.
- Headless Chrome at phone width against the owner's node: no account request, first sound after
  3.1 s, media controls filled.
- A simulated program added during playback started on time, and the running track was not reloaded.
- With a node clock 20 minutes ahead of the device, the app followed the node.
- Search against the real node (read only): "Rasov just" finds "Just to be in" in 0.3 s; before, the
  same phrase returned nothing.
- `qortalOwnerRuntime.test.tsx` now waits up to 10 s for an element. Its first test was unstable on a
  busy computer.

Not checked: Hub itself, a real phone, system media controls on a real device, and any signed action.
