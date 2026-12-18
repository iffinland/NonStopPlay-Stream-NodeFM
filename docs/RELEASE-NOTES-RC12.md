# NodeFM for Qortal — 0.1.0-qortal-rc.12

A new look, a full schedule, My Likes, downloads and slow light effects.
Released on 2026-12-18.

## For listeners

- **Auto / Light / Dark** color theme. Pages use the full screen width.
- **Schedule** shows the station's programs by day, week or month, on your own
  clock. On the radio page the next program counts down to its start
  ("Time remaining to start show: 1 H 24 min"); a program on air shows
  **ON AIR**.
- **My Likes** lists the tracks you liked. Play them all, or make a playlist
  from them. **Add to my playlist** in Track Details and on playlist tracks puts
  a track in one of your playlists or a new one, as a draft.
- A small arrow next to a track saves its audio file through Hub.
- Station Notices sit beside the song on wide screens and scroll slowly by
  themselves. Point at them or touch them to stop and read. On phones they fold
  into a bar.
- Slow light effects around the top of the radio page, when the station turns
  them on. Nothing flashes. **✦ Effects** in the header turns them off.
- Playlists show a cover. You can edit and delete your own playlists. A playlist
  whose tracks were removed from the station still opens.

## For the station

- **Light effects** in Station settings: Christmas lights (off, on, or from
  1 December to 6 January) and a default show effect (spotlights, lasers or
  neon). Each program or recurring program can choose its own effect or none.
- **Add Tracks** shows the library beside the playlist, hides tracks already in
  it, shows the newest first, filters by "added since the last version" or the
  last day, week or month, and adds all shown tracks at once.
- **Delete Playlist** removes a station playlist and its versions in one Hub
  approval, unless it is on air, scheduled or the jingle playlist.
- Uploads: up to 500 MiB per file and 2 GiB per batch. Published rows leave Bulk
  Import and Bulk Submit.
- **Block a sender**: the station ignores the account's submissions and Likes.
- A Request Show leaves out tracks longer than its **Longest track** (10 min by
  default).
- Playlists can get their own cover under **Edit Info**.
- The Admin dashboard **Active listeners** card counts the accounts that liked a
  track, submitted music or made a playlist, and lists the most liked tracks.

## Updating

1. Publish the runtime ZIP as the existing APP. Existing content and settings
   stay; no playlist or schedule needs to be published again.
2. Close and reopen the app on every device.
3. Optional: turn on light effects in Station settings and save the station.

## Known limits

- **Active listeners** is not a live count. Listening leaves no trace on
  Qortal, so listeners who never like, submit or make a playlist are not
  counted.
- A download reads the whole file before Hub's save dialog opens; a long DJ set
  takes a while.
- Playback needs Hub and the app to stay open; Android background playback is not
  supported. On iOS the previous track ends without a fade.
- Older open copies of the app ignore light effects; they play the same radio.

## Assets

- **NodeFM_0.1.0-qortal-rc.12.zip** — the runtime, for `qortal://APP/NodeFM/`.
- **NodeFM_0.1.0-qortal-rc.12_release-source.zip** — source, documentation and a
  checksum snapshot of the release commit.
- **SHA256SUMS** — checksums of both ZIPs.

The release job rebuilds the source and compares every application file with the
runtime ZIP. Automated checks: 1288 tests in 159 files, type check, build, ESLint
and formatting.

License: GPL-3.0-only.
