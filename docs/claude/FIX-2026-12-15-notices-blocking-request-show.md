# 2026-12-15: ON AIR, notices beside the song, Request Show track limit, blocked senders

Owner request (2026-12-15, second round on `feature/layout-themes`):

1. In Upcoming Schedule a program on air shows only "ON AIR"; only the next
   program counts down.
2. Station Notices beside the song info, about 30% wide, scrollable with a
   visible scrollbar, translucent, no taller than now; on phones below the song
   and closed by default.
3. Request Show must not take very long liked tracks (a 3 h DJ set in a 1 h
   show). Owner chose a per-show **Longest track** field, 10 min by default,
   that also applies to the fallback.
4. Block an account from sending tracks and playlists (spam). Owner chose a
   **Block sender** button on pending submissions, the list with Unblock in
   Station Settings, pending items hidden, accepted tracks kept, an honest
   message to the blocked account, and Likes from it ignored.
5. The default cover had lost its transparent background.

## Changes

- **ON AIR.** `RadioPage` renders a started event as
  `.radio-page__upcoming-on-air` with the title and a green `ON AIR` badge, no
  time and no countdown.
- **Notices.** `StationNotices` has `variant="aside"` for the radio page. From
  900px (`NOTICES_ASIDE_QUERY`, `src/hooks/useMediaQuery.ts`) it is an
  `<aside>` in a second hero column (`minmax(220px, 30%)`); it is absolutely
  positioned inside its cell, so the song details decide the hero height and
  long text scrolls in `.station-notices__scroll` (thin visible scrollbar,
  keyboard focusable). Below 900px it is a closed `<details>` bar with a count.
  Nothing is shown without active notices; a failed or incomplete load is still
  reported. The About page keeps the panel variant.
- **Request Show.** `DynamicProgramDefinition.maxTrackDurationMs` (optional;
  missing means 10 min, `DEFAULT_REQUEST_SHOW_MAX_TRACK_MS`). Generation drops
  longer tracks before ranking and fallback. The admin form has **Longest track
  (minutes)**; the list shows "tracks up to N min". Already published
  occurrences are not regenerated.
- **Blocked senders.** `Station.blockedSenders` (address, optional name,
  blockedAt; at most 1000; an invalid list is dropped on read like `jingles`).
  `src/features/station/blockedSenders.ts` holds the pure helpers and messages;
  `useSenderBlocking` saves the station through the normal Hub flow.
  `BlockSenderButton` (confirm, then Hub) is on pending cards in Listener
  Uploads and Playlist Submissions; their pending items from blocked accounts
  are hidden with a count note; the dashboard count skips them.
  `BlockedSendersPanel` with **Unblock** is under Station Notices in Station
  Settings. The submit form, bulk submit and listener playlist submission show
  "This station does not accept submissions from your account." `likeStore`
  rejects a blocked address (`SENDER_BLOCKED`), so Like counts, `isLiked` and
  Request Show ranking ignore it; `toggleLike` explains why.
- **Cover.** `src/assets/default-cover.webp` rebuilt from the owner's picture
  with alpha (480×480, 30 KB).

## Limits

- Qortal cannot stop an account from publishing on QDN. NodeFM ignores what a
  blocked account sends; it does not delete anything.
- A Request Show lineup that is already published keeps its tracks.

## Checks

- `npx vitest run`: 154 files, 1250 tests passed (new: `blockedSenders`,
  `stationNoticesAside`, likeStore blocked Likes, Request Show longest track,
  ON AIR row).
- `npx tsc -b`, `npm run lint`, `npm run format:check`, `git diff --check`,
  `npm run build`: clean.
- Read-only browser preview against the mainnet node (writes blocked): radio
  page at 1600px dark and light and at 390px, Station Settings, Request Show
  form. The station's current notice text begins with "OIN THE NODEFM TEAM!";
  that is the published text, not a rendering error.
