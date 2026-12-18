# Schedule page, My Likes, downloads, notices scroll, light effects, listener activity

Date: 2026-12-18. Branch `feature/layout-themes`, local commit on top of
`6376773`. Not pushed, not published.

## What changed

1. **Active listeners** card on the Admin dashboard. It counts the distinct
   accounts that liked a track, submitted music or published a listener
   playlist: today (from midnight on the browser clock), 7 days, 30
   days and all time. It also shows the activity kinds for 30 days and the five
   most liked library tracks. The station publisher name is left out. It is not
   a live listener count: listening leaves no trace on Qortal, so the card says
   so.
   Files: `features/admin-dashboard/listenerActivity.ts`,
   `ListenerActivityCard.tsx`, `pages/admin/AdminDashboard.tsx`.
2. **Station Notices scroll by themselves** (wide-screen side panel). They wait
   3 s, move up at 14 px/s, wait 4 s at the end and go back to the top. Pointer,
   focus, touch or the wheel stops them; they continue 4 s after the reader
   leaves, from where the reader left them. Off with reduced motion.
   Files: `hooks/useAutoScroll.ts`, `features/notices/components/StationNotices.tsx`.
3. **My Likes** page (`/my-likes`): the account's liked tracks, newest first,
   **Play all**, **Make a playlist from these** (a local draft "My Likes", opened
   in the editor). **Add to my playlist** (list icon on rows, button in Track
   Details) adds a station track to a chosen listener playlist or a new one. A
   published playlist is first turned into a draft with its current tracks; the
   result is always a local draft, nothing is published.
   Files: `pages/MyLikesPage.tsx`, `features/listener-playlists/components/AddToMyPlaylistButton.tsx`,
   `draftFromPublishedListenerPlaylist` in `listenerPlaylistService.ts` (also
   used by the editor now), `getTrackIdsLikedByUser` in `likeStore.ts`.
4. **Schedule page** (`/schedule`, "Full schedule →" below Upcoming Schedule,
   Schedule in the header): Day, Week (Monday first) and Month views on the
   listener's clock. A program crossing midnight appears on both days. Month
   lists only the days with programs.
   Files: `features/schedule-view/scheduleCalendar.ts`, `pages/SchedulePublicPage.tsx`.
5. **Audio download**: a small arrow on track rows (playlist pages, listener
   playlist pages, My Likes). It fetches the audio through the node and hands
   it to Hub's `SAVE_FILE` request, which opens Hub's save dialog. Outside Hub
   it falls back to a browser download. The file is named
   `Artist - Title.ext`. `SAVE_FILE` was added to the bridge allowlist.
   Files: `features/tracks/services/trackDownload.ts`,
   `components/TrackDownloadButton.tsx`, `qortium/bridge.ts`.
6. **Light effects** on the radio page's top box, all slow (glow 3–4 s,
   sway/glide 9–14 s, hue 20 s), no flashing:
   - Christmas lights: Station settings Off / On / automatic 1 Dec – 6 Jan;
   - show effect: spotlights, lasers or neon. Station default in Station
     settings; each program or recurring program can choose its own or **No
     effect**. The program on air decides, as with ON AIR;
   - **✦ Effects** in the header lets a listener turn them off (kept in
     localStorage); it is shown only while an effect is offered;
   - with reduced motion, the bulbs stay lit and spotlights/lasers are hidden.
     Data: `Station.effects`, `ScheduleEvent.effect`, `ScheduleRecurrence.effect`
     (see `docs/QORTIUM-DATA-MODEL.md`). Unknown effect values are ignored, not
     rejected, so older versions keep reading newer records. Effects never touch
     the timeline or the player.
     Files: `features/effects/*`, `StationSettingsPage.tsx`,
     `ProgramEffectField.tsx`, both schedule editors, `scheduleService.ts`,
     `recurrenceCompiler.ts`, `stationService.ts`, `types/domain.ts`.

Not done (left for later): light that reacts to the music.

## Checks

- `npx vitest run`: 159 files, 1288 tests pass (new: `autoScroll.test.ts`,
  `listenerFeatures.test.ts`, a Like-list test in `likeStore.test.ts`).
- `npx tsc -b`, `npm run lint`, `npm run format:check`, `git diff --check`:
  clean. `npm run build`: OK.
- Read-only preview against the mainnet node (writes blocked): radio page with
  the schedule link and the notices scrolling, Schedule Week/Day/Month, My Likes
  (18 likes of the test account, 2 no longer in the library), Admin dashboard
  card (8 accounts in 7 days, 12 in 30 days), Station settings effects section,
  Schedule Program with the Stage effect field. No app errors; the only console
  message is the node script's own "request timed out", because there is no Hub
  in the preview.

## Not tested here (needs Hub)

- `SAVE_FILE` save dialog and the downloaded file.
- Saving effects in Station settings and on a program, and seeing them on the
  radio page (the preview cannot publish).
- Adding to a published playlist and publishing that draft.
