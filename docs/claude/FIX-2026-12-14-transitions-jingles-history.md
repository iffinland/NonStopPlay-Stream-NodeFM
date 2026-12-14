# Transitions, jingles, history and local time, 2026-12-14

Branch `feature/transitions-jingles-history`, on top of the RC.10 release commit
`5f036d6`. Local only: nothing was pushed or published.

## What changed

- **Transitions.** The next track is loaded in a second media element up to 30
  seconds early and starts at the timeline boundary. The end of the previous live
  track fades out under it. Playlists use the same preparation, without the fade.
- **Exact change time.** The clock ticked once a second, so a change came up to a
  second late. It now also ticks at the change itself.
- **Jingles.** Station settings select a playlist and the number of songs between
  jingles. Jingles stay out of Coming Up, Recently Played, Request Shows and the
  track that plays while the live one downloads.
- **Recently Played.** Up to five songs, calculated from the same timeline.
- **Local time.** The radio page uses the listener's timezone and shows the station
  time below a program when it differs. UTC is in the tooltip of the song lists.
- **Station picture.** Tracks and playlists without a cover show
  `src/assets/default-cover.webp` (480 px, 15 kB, from the picture the owner
  supplied, on white because its transparent area has a defect). Nothing is
  published for this.

## Fault found and fixed

Coming Up left out the first track after a program, and after a program start it
still listed tracks of the previous source. An old test expected the first error.
A new test now checks every listed track against the live state.

## Compatibility

`station.jingles` is optional. RC.10 ignores it, so a listener with an open older
version hears another position once jingles are enabled. Listeners must reopen the
app after the release, before the station enables jingles.

## Limits

- On iOS, browsers ignore the volume set by a page: the previous track would end
  without a fade.
- A track that is not on the node yet cannot be prepared. The change then waits for
  the download, as before.
- If a program is deleted from the schedule, Recently Played shows what the
  remaining schedule says.

## Checks

- 1218 tests in 149 files, type check, ESLint, Prettier and the build pass.
- Headless Chrome against the owner's node, read-only, two runs at one real track
  change: the new track was audible 13 and 37 ms after the boundary, while the
  previous one was still playing its last two seconds.
- Not tested in a browser: jingles, the settings page, Hub and phones.
