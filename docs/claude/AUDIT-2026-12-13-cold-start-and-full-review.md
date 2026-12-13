# Cold-start and full-project audit (2026-12-13)

Read-only audit. No application code, QDN data or Git history was changed.

## Subject

- **Code:** branch `fix/audit-2026-12-02` at `ceeaf18`. `origin/main` (`ac37c88`)
  has this branch merged (PR #1); the local `main` is older.
- **Live app:** `APP/NodeFM` serves `index-Bb8ghy7O.js`, the build made from that
  branch. The measurements below therefore include the 2026-12-02 fixes.
- **Platform:** Qortal Core 6.1.9 (`108bf191`) and Hub (`8b71e175`) sources, and the
  owner's synced 6.1.9 node through the SSH tunnel (about 0.14 s per request).
- **Method:** the live app in headless Chrome, a replay of the app's audio
  readiness calls, and a local proxy that injects one fault at a time.
- **Not tested:** real Hub, Android, and an empty node. The test suite was not run,
  because no code changed. Admin and editor pages were reviewed in the code and
  against the 2026-12-02 audit, not operated.

Scripts and raw traces: `0.-DEVELOPMENT/reports/nodefm-cold-start-trace/`.

## Conclusion

The remaining delay is mostly not the station data. It is the audio file and how
the app waits for it. On a warm node the station data was ready at 5.1 s, but sound
started at 12.4 s. In all four fault
tests no sound started within the 55 s window, and in three of them the app showed no
error or a wrong state.

Four defects can each stop the radio. All four were reproduced with the live build.

## Blockers (reproduced)

### N-01 — A fully downloaded track is not recognised (High)

`src/qortium/qdn.ts:168-246`, `ensureQdnResourceReady`

- Core reports `READY` only after the resource has been **built**. A finished
  download reports `DOWNLOADED` and stays there until someone requests a build.
- The app requests a build once, before polling. If the download finishes later,
  every poll returns `DOWNLOADED`. The app then throws "QDN resource is not
  ready", waits 5–10 s and starts again.

| Track on the owner's node       | Downloaded at | Accepted by the app's flow |
| ------------------------------- | ------------- | -------------------------- |
| Just to be in (4.4 MB, cold)    | 19.3 s        | 29.0 s                     |
| Powerful (14.7 MB, cold)        | 20.1 s        | 28.5 s                     |
| No Time (7.5 MB, already local) | 0 s           | 0.5 s                      |

In the browser test the file was downloaded at about 21 s and the app accepted it
at 36 s.

**Fix:** request a build again whenever the status is `DOWNLOADED`. Keep waiting
while the chunk count grows, instead of stopping after 8 polls. Give up only when
there is no progress for a set time.

### N-02 — Live resync prevents playback on a slow connection (High)

`src/features/radio/player/useLiveRadioPlayer.ts:354-382`, `src/audio/AudioEngine.ts:63-82`

- The player compares its position with the station clock every second and seeks if
  they differ by more than 3 s. It does this while audio is still buffering.
- Each seek cancels the running range request and starts another. If the first
  bytes take longer than about 3 s, this repeats forever.
- With 4 s added per audio request, the app seeked every 4 s for the whole 55 s test
  and never played. The same loop also appeared in the `stuck` test with no delay
  on the audio file itself: no playback in the 18 s after the file was accepted.
- `play` is treated as `playing`, and `waiting` is ignored afterwards. The button
  shows Pause and no loading text, although nothing is heard. In the normal trace
  this false state lasted 5.5 s.

**Fix:** resync only after a real `playing` event, when the element is not seeking
and has enough data, and with a pause between corrections. Set `playing` from the
`playing` event only. Add a visible buffering state.

### N-03 — A temporary node error is read as "does not exist" (High)

`src/qortium/qdnReadError.ts:85-110`, `src/features/station/services/stationStore.ts:121-158`

- Core returns code **1401 / HTTP 404 for every failed read**, including "Data
  unavailable. Please try again later." (`ArbitraryResource.download`, final catch).
- The app treats every 1401 as confirmed absence. The bridge then does not retry.
- When the station document answered this way, the app showed **"No station
  configured"** after 6 s and stayed there. No retry and no error was shown.
- This also defeats fix A-02 of 2026-12-02 for records read individually: an
  unavailable schedule event or Like is silently dropped. Its tests use the message
  without the code, so they do not catch this.
- Admin risk (from code, not tested): in this state Station Settings treats the next
  save as creating a new station instead of editing the existing one.

**Fix:** treat as absent only Core's "Couldn't find PUT transaction" message or the
status `NOT_PUBLISHED`. Everything else is temporary and must be retried.

### N-04 — One audio error silences the radio (High)

`src/audio/AudioEngine.ts:102-104`, `src/features/radio/player/useLiveRadioPlayer.ts:311-352`

- After a media error the track still counts as loaded, so the retry timer skips it.
- The page shows only the player hook's error, not the engine's. One HTTP 500 left
  the radio silent for the rest of the 55 s test with no message and no Retry button.
- By the code, it recovers only at the next track. During a 3 h 47 min set, that can
  take hours.

**Fix:** on a media error, clear the loaded state, retry with increasing delays and
show the state.

### N-05 — Very long tracks cannot start on a new node (High)

- Core sends the first byte only after the **whole** file is local.
- At audit time the live program was one 3:47:40 track: **219 MB, 420 chunks**.
- Cold tracks arrived at about 0.2–0.7 MB/s. At that rate the first listener on a new
  node waits roughly 5–20 minutes. This is an estimate; the 219 MB file was already
  on the owner's node.
- Nine of the 19 tracks I reconstructed for the default rotation were not local on
  the owner's node either.

**Fix:** split long sets into parts of 5–10 minutes when publishing; the timeline
already supports consecutive tracks. Until then, warn above about 25 MB and prefer
tracks that are already well distributed.

### N-06 — A playlist needs every file before the first one plays (High, from code)

`src/features/playlists/services/publicPlaylistService.ts:563-613`, `src/pages/PlaylistDetailPage.tsx:100-125`

- Play checks every track at once, with no concurrency limit. If one is not ready,
  nothing plays. Because of N-01, a cold node usually fails this check.
- Listener playlists skip missing tracks but still wait for all of them.

**Fix:** start with the first ready track and resolve the next 2–3 during playback.

## Performance and cold start

Warm trace: 114 requests. Station data usable at 5.1 s, sound at 12.4 s.

| ID   | Severity | Finding                                                                                                                                                                                                                               | Fix                                                                                                                                   |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| P-01 | High     | The next track is not prepared in advance. Its download starts only when the current one ends, so the listener hears silence and misses the beginning.                                                                                | Request a build for the next 2–3 tracks and the next program as soon as the current one plays.                                        |
| P-02 | High     | Track changes wait for station data again. The registry cache lasts 15 s and the view 60 s, so a normal track change re-reads the registry (94 KB) and all manifests (121 KB) first. The registry part alone took 1.7 s in the trace. | For reads, use the cached data immediately and refresh in the background. Keep fresh checks for writes.                               |
| P-03 | High     | Nothing is kept between visits. Every opening repeats the whole chain.                                                                                                                                                                | Save the last valid station view locally, show it immediately and refresh in the background.                                          |
| P-04 | High     | Likes start before the station data: 53 of the 114 requests, plus publisher name lookups, six at a time. A browser normally allows six HTTP/1.1 connections per host, so slow Likes on a cold node can hold back the radio.           | Start Likes after the first sound, with concurrency 2.                                                                                |
| P-05 | Medium   | Station data loads in series: name → status → access document → names → statuses → manifests → searches → versions → tracks. The manifest status calls took 1.9–2.0 s; reading the files took 0.1–0.25 s.                             | Read the documents directly and use the status call only to explain a failure. Run the old-resource searches alongside the manifests. |
| P-06 | Medium   | The first playback waits for the metadata of every track in the rotation. The playlist version already has the durations, so only the current track's record is needed.                                                               | Load the current and next five tracks first, then the rest.                                                                           |
| P-07 | Medium   | The screen is empty until 1.0 MB of uncompressed JavaScript has loaded (Core sends it without gzip or cache headers). Content appeared at 1.1 s through the tunnel.                                                                   | Put a small loading view in `index.html`. Remove `music-metadata` (about 220 KB) from the listener's startup path.                    |
| P-08 | Medium   | Covers wait for the full readiness check before showing. In the trace the cover appeared after 26 s.                                                                                                                                  | Give the image its URL directly and fall back on error. Cache the result (B-09).                                                      |

## Correctness and user experience

| ID   | Severity | Finding                                                                                                                                                                                            | Fix                                                                                                                                       |
| ---- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| U-01 | High     | The schedule is loaded once per session. A listener who keeps the app open does not receive new programs, a new default playlist or a new Request Show, and hears something different from others. | Check for changes every 5 minutes and switch at a track boundary.                                                                         |
| U-02 | High     | Station and timeline load errors are not retried automatically. One temporary failure leaves the radio stopped until the listener presses Retry.                                                   | Retry after 5, 15, 30 and then 60 s.                                                                                                      |
| U-03 | High     | While audio downloads (4–28 s in the test) the page shows the track title but no loading text, and Play is disabled without a reason.                                                              | Show "Downloading track 8/10" from Core's chunk counts and a "Loading" state on the button.                                               |
| U-04 | Medium   | The app asks for the account on opening, so a first-time listener gets a Hub permission dialog before hearing anything.                                                                            | Ask only when the listener uses Like, My Playlists, Submit Music, a message or a tip. Remembered sign-in needs an owner decision (below). |
| U-05 | Medium   | On a phone, the cover, title and five buttons come first; notices and Coming Up are below the fold.                                                                                                | Keep Like visible and move Details, Message, Tip and Share into one menu.                                                                 |
| U-06 | Medium   | QDN search sends the whole text as one query with a limit of 20. This matches the owner's note that multi-word search does not work well.                                                          | Search by words, rank title and artist matches, add Q-Music, EarBump and EnjoyMusic filters and paging. Offer it to listeners too.        |
| U-07 | Low      | Volume is not remembered, and the system media controls show no title or cover.                                                                                                                    | Store the volume; use the Media Session API where supported.                                                                              |
| U-08 | Low      | The broadcast position uses the device clock. A wrong clock means a different track or position.                                                                                                   | Compare with node time (`clock.ts` already isolates this) and correct large differences.                                                  |

## Still open from the 2026-12-02 audit

B-08 to B-20, C-02 to C-06, D-02 to D-06 and E-01 to E-03 were outside that fix run,
and the branch contains no later change to them. The most useful ones for users are:

- **B-08 and B-09:** records on the Playlists pages load one by one, and covers are not cached.
- **C-03:** results over the search limit are cut without warning.
- **C-04:** there is no fallback when the registry cannot be read. Fix it together with P-02 and N-03.
- **B-12:** the playlist editor is slow with a large library.

## Dependencies and automation

- `npm audit` reports 3 vulnerabilities in production dependencies (1 high, 2 moderate),
  including React Router. Most listed React Router issues concern server features this
  app does not use, so real exposure looks low. Update it in the next release anyway.
- The only GitHub workflow publishes releases. Tests, lint and build do not run on pull
  requests.
- `CLAUDE.md` still mentions the deleted `AudioEngine.ts.bak`.

## Recommended order

1. **The radio always starts:** N-01 to N-04, U-02, U-03. Small, local changes with
   the proxy scenarios as regression tests.
2. **No waiting between tracks:** P-01, P-02, P-04, N-06.
3. **Fast opening:** P-03, P-05 to P-08. Target: last known station view in under 1 s on a
   return visit, and sound within about 3 s when the file is already on the node. These
   are targets, not measurements.
4. **Content and comfort:** N-05, U-01, U-04 to U-08, then the open older findings.

Stages 1 and 2 do not change the published data or the shared broadcast position.

## Owner decisions

1. **What to play while the live track is still downloading?** Recommended: play another
   ready track from the station, labelled "Downloading the live track", then join live.
   The alternative is silence with a progress indicator.
2. **Long DJ sets:** recommended to split them into parts when publishing. This changes the
   upload flow and how such sets appear in the library.
3. **Sign-in:** recommended to ask only when needed. Returning users would then no longer be
   signed in automatically on opening, so Admin appears after they press Connect.
