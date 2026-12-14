# NodeFM for Qortal — 0.1.0-qortal-rc.11

Smoother radio: no gap between tracks, jingles, and songs of the same artist kept
apart. Released on 2026-12-14.

## For listeners

- The next track starts without a gap. If the previous one is still playing, it
  fades out under the new one.
- **Recently Played** lists the last songs that were on air.
- Times are on your own clock. The station time is shown below a program when it
  differs.
- Tracks and playlists without a cover show the station picture.
- **Coming Up** now follows program starts and ends correctly. It left out the
  first track after a program.

## For the station

- Songs of the same artist are kept apart in the default rotation and in shuffled
  programs. An artist with more than half of the songs cannot be separated
  completely.
- **Jingles**: put short station tracks in their own private playlist. Choose it in
  Station settings, together with the number of songs between jingles.
- Programs played as listed and Request Shows are not changed by either.

## Updating

1. Publish the runtime ZIP as the existing APP. Existing content and settings stay.
2. Close and reopen the app on every device. An older open copy plays another
   position than the new one once step 3 or jingles are in use.
3. Publish a new version of each playlist, and use **Put on Air** for the default
   rotation. Only versions published with this release store the artists. Scheduled
   programs use the version that was chosen for them.

## Known limits

- The separation of artists has automated tests, but was not tested in Qortal Hub
  before the release. The other functions were.
- Playback needs Hub and the app to stay open; Android background playback is not
  supported.
- On iOS the previous track ends without a fade.
- If one account changes the station on a second device before its previous change
  is visible there, the previous change can be lost.

## Assets

- **NodeFM_0.1.0-qortal-rc.11.zip** — the runtime, for `qortal://APP/NodeFM/`.
- **NodeFM_0.1.0-qortal-rc.11_release-source.zip** — source, documentation and a
  checksum snapshot of the release commit.
- **SHA256SUMS** — checksums of both ZIPs.

The release job rebuilds the source and compares every application file with the
runtime ZIP. Automated checks: 1225 tests in 150 files, type check, build, ESLint
and formatting.

License: GPL-3.0-only.
