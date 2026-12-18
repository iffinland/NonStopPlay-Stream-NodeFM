# NodeFM Station for Qortal

Scheduled auto-DJ radio for Qortal. Listeners join a shared broadcast position
computed from published playlist versions, schedules, verified track lengths and
the station clock. No continuously running streaming server is required.

Working repository: <https://github.com/iffinland/NonStopPlay-Stream-NodeFM>.

## Runtime-accepted Qortal release

**0.1.0-qortal-rc.11 — released on the owner's instruction (2026-12-14).**

- [Release page](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/tag/v0.1.0-qortal-rc.11)
- [Runtime APP ZIP](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/download/v0.1.0-qortal-rc.11/NodeFM_0.1.0-qortal-rc.11.zip)
- [Release source ZIP](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/download/v0.1.0-qortal-rc.11/NodeFM_0.1.0-qortal-rc.11_release-source.zip)
- [SHA256SUMS](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/download/v0.1.0-qortal-rc.11/SHA256SUMS)

The owner tested this version in Qortal Hub, except the separation of songs by the
same artist, which was added afterwards. The runtime ZIP has index.html and LICENSE
at root. Publish it as the existing default-identifier APP, `qortal://APP/NodeFM/`.
The source ZIP contains the release commit, documentation and a file checksum
snapshot. See [release notes](docs/RELEASE-NOTES-RC11.md) and
[owner acceptance](reports/QORTAL-RC11-ACCEPTANCE.md).

Implemented and accepted:

- owner-managed named collaborators/DJs publishing under their own names/wallets;
- durable removal, complete station discovery and bounded long metadata;
- one Hub approval for complete uploads, bulk selections, programs and lineups;
- visible start/end dates, Once/Daily/Weekly selection and real period review;
- full Upcoming Schedule names on phones, progress and in-app audio preview;
- encrypted native owner Chat, QORT tips, listener/public playlists and moderation;
- deterministic foreground radio, scheduled programs and Request Show playback.

See [user/station guide](docs/USER-GUIDE.md),
[schedule UI](docs/QORTAL-SCHEDULE-UI.md),
[batch publication](docs/QORTAL-BATCH-PUBLISHING.md) and
[collaborators](docs/QORTAL-COLLABORATORS.md).
Keep Hub/the APP open for supported playback; Android background operation is
outside this release's scope. Update/reopen all working APP tabs.

## After RC.11 (not released yet)

- light, dark and automatic color theme, for the public and admin pages;
- wider pages: the library, playlists and radio lists use the screen width;
- the playlist editors show the library and the playlist side by side;
- the next program in Upcoming Schedule counts down to its start; a program on
  air shows only **ON AIR**;
- Station Notices sit beside the song on wide screens and fold into a bar on
  phones;
- a Request Show leaves out tracks longer than its **Longest track** (10 min by
  default);
- the station team can block an account from sending tracks and playlists; its
  Likes are not counted either;
- the default station picture has a transparent background again;
- **Add Tracks** hides the tracks already in the playlist, shows the newest
  first, can show only tracks added since the last version or in the last
  day/week/month, and adds all shown tracks at once;
- the Published Versions list of a playlist is readable again;
- the header shows only NodeFM; the radio page has no separate title any more;
- Bulk Import and Bulk Submit accept files up to 500 MiB each and up to 2 GiB
  per batch (was 100 MiB per batch);
- after a successful publish, Bulk Import and Bulk Submit drop the published
  rows, so the window is empty when opened again;
- the next program in Upcoming Schedule says **Time remaining to start show:
  1 H 24 min**;
- **Delete Playlist** in the admin playlist editor removes a station playlist
  and its versions in one Hub approval, unless it is on air, scheduled or the
  jingle playlist;
- listeners can edit and delete their own playlists from the playlist page and
  from My Playlists; a deleted playlist stays on QDN as private and hidden;
- a playlist whose tracks were removed from the station opens without them
  instead of showing an error; listener playlists are labelled as such;
- playlists show a cover: their own cover if one was added, otherwise a cover
  of one of their tracks, otherwise the default picture; station and listener
  playlists can get their own cover under **Edit Info**;
- a **Schedule** page shows the programs by day, week or month on the
  listener's own clock;
- **My Likes** lists the tracks you liked; play them all or make a playlist
  from them; **Add to my playlist** in Track Details and on playlist tracks;
- a small arrow next to a track saves its audio file;
- Station Notices scroll slowly by themselves and stop while you read;
- slow light effects on the radio page: Christmas lights, and spotlights,
  lasers or neon for a program; listeners can turn them off;
- the Admin dashboard counts the accounts that liked, submitted music or made a
  playlist, and shows the most liked tracks.

## New in RC.11

- the next track starts without a gap, and the end of the previous one fades out;
- songs of the same artist are kept apart in shuffled playback;
- station jingles between the songs (Station settings);
- **Recently Played** on the radio page;
- program times on the listener's own clock, with the station time below;
- tracks and playlists without a cover show the station picture.

Earlier versions: [RC.10](docs/RELEASE-NOTES-RC10.md), [RC.9](docs/RELEASE-NOTES-RC9.md).
Details, checks and limits: the reports in [docs/claude](docs/claude/).

## Build and publish

```bash
npm ci
npm test
npm run build
npm run lint
npm run format:check
```

Package the **contents** of `dist/`, with `index.html` at the ZIP root, and retain
`LICENSE`. Publish the runtime ZIP as the existing Qortal APP using its default
identifier. Do not publish the source ZIP. The registered owner of the deployed
APP name receives owner access. Only accounts granted by this owner receive
collaborator Admin access; all other accounts remain station guests.

Publishing/signing/fees use Qortal Hub approvals. Do not repeat an unknown signed
request: for bulk work, use Check pending publications, then continue confirmed
progress. Read-only refresh/reload controls send no new publication transaction.
Preview Audio opens inside the app, pauses the global player only when preview
playback starts and unloads when closed. Resume radio explicitly afterwards.

See [Qortal phase 2 and operator checks](docs/QORTAL-PHASE2.md),
[phase 1 identity/playback](docs/QORTAL-PHASE1.md),
[release runbook](docs/RELEASE.md) and
[accepted RC.5 checkpoint](reports/QORTAL-RC5-ACCEPTANCE.md).

## Source provenance and scope

Imported from the read-only Qortium repository
<https://github.com/iffinland/nodefm-station> at
`654d17f30065ed7a5c3ce0579ae386180128a5a0`.
Import: `353092e5e999fa8194a6fa7b2f3ca37e3c1a2020`;
audit baseline: `51b145eee892bd99bd43a6640f6cbe2e2f4e36b4`.
The original Qortium repository is unchanged. Port commits preserve target history.

The deterministic timeline, scheduling and domain model come from the imported
product. Qortal-specific boundaries and accepted scope are described in the
[compatibility audit](docs/QORTAL-PORT-AUDIT.md). Older Qortium specifications and
iteration reports are historical unless superseded by the Qortal documents.

Durable specifications:

- [Project vision](docs/PROJECT-VISION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Imported data model](docs/QORTIUM-DATA-MODEL.md)
- [Radio timeline](docs/RADIO-TIMELINE-SPEC.md)
- [Player](docs/PLAYER-SPEC.md)
- [Admin](docs/ADMIN-SPEC.md)
- [Roadmap](docs/ROADMAP.md)

## Verification and workflow

**143 test files / 1190 tests passed**, with TypeScript/Vite production build,
ESLint, formatting and whitespace checks. The owner tested RC.10 in Qortal Hub.
See [acceptance and release provenance](reports/QORTAL-RC10-ACCEPTANCE.md).
Controlled host fixtures supplement that runtime result; tests send no live
QDN publication, payment or Chat.

Follow [AGENTS.md](AGENTS.md). New development iterations are delivered as runtime
and source ZIPs; commit/push follows owner authorization after runtime acceptance.
Tag, official release and deployment require separate authorization.

License: GPL-3.0-only; see [LICENSE](LICENSE).
