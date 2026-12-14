# NodeFM for Qortal — 0.1.0-qortal-rc.10

The radio starts sooner, recovers by itself and is easier to run. The owner
tested this version in Qortal Hub on 2026-12-14. It contains everything since
RC.9.

## For listeners

- The radio starts on a node that has not downloaded the music yet, and recovers
  by itself after a temporary error. While the live track downloads, another
  station track plays and the page shows the progress.
- The next tracks are prepared in advance, so track changes wait less.
- On a return visit the station appears from the last known data before the node
  has answered.
- Playlists open without waiting for covers and start with the first ready track.
- The Hub account is asked for only when it is needed: Like, My Playlists, Submit
  Music, a message or a tip. Declining a tip or message says that nothing was sent.
- An open app follows schedule changes within about five minutes.
- The volume is remembered, and the system media controls show the track where the
  platform supports them.
- On phones, Like stays visible and the other actions are under **More**.

## For the station

- **Put on Air** in the playlist editor makes a version the default rotation.
- **Playback order**: a scheduled program can keep the order of the playlist.
- A Request Show without a published lineup no longer silences the station. The
  default rotation plays, and the dashboard shows a warning.
- **Remove** in the library first lists where the track is used.
- Track length is measured from the file. Some MP3 files were stored several times
  too long before, which shifted the schedule. Tracks already in the library keep
  their stored length.
- A new station change is refused while the node does not show the previous one
  from the same browser, because it would erase it.
- "Add from QDN" searches word by word and can filter by Q-Music, EarBump and
  EnjoyMusic.
- The week view draws programs that end at midnight correctly.
- Manage admins shows how large the station data is.

## Updating

- Publish the runtime ZIP as the existing APP. Existing content and settings stay.
- Close and reopen the app on every device. An older open copy ignores the new
  playback order and plays such a program shuffled.
- The station owner presses **Connect** before Admin appears.

## Known limits

- Playback needs Hub and the app to stay open; Android background playback is not
  supported.
- If one account changes the station on a second device before its previous change
  is visible there, the previous change can be lost.
- A very long set still has to be downloaded completely before it starts. Another
  track plays meanwhile.

## Assets

- **NodeFM_0.1.0-qortal-rc.10.zip** — the runtime, for `qortal://APP/NodeFM/`.
- **NodeFM_0.1.0-qortal-rc.10_release-source.zip** — source, documentation and a
  checksum snapshot of the release commit.
- **SHA256SUMS** — checksums of both ZIPs.

The runtime ZIP is byte for byte the tested archive. The release job rebuilds the
source and compares every application file with it. Automated checks: 1190 tests in
143 files, type check, build, ESLint and formatting; `npm audit` reports no known
vulnerabilities.

License: GPL-3.0-only.
