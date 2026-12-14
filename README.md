# NodeFM Station for Qortal

Scheduled auto-DJ radio for Qortal. Listeners join a shared broadcast position
computed from published playlist versions, schedules, verified track lengths and
the station clock. No continuously running streaming server is required.

Working repository: <https://github.com/iffinland/NonStopPlay-Stream-NodeFM>.

## Runtime-accepted Qortal release

**0.1.0-qortal-rc.10 — tested and accepted by the owner in Qortal Hub (2026-12-14).**

- [Release page](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/tag/v0.1.0-qortal-rc.10)
- [Runtime APP ZIP](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/download/v0.1.0-qortal-rc.10/NodeFM_0.1.0-qortal-rc.10.zip)
- [Release source ZIP](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/download/v0.1.0-qortal-rc.10/NodeFM_0.1.0-qortal-rc.10_release-source.zip)
- [SHA256SUMS](https://github.com/iffinland/NonStopPlay-Stream-NodeFM/releases/download/v0.1.0-qortal-rc.10/SHA256SUMS)

The runtime ZIP is exactly the tested archive, with index.html and LICENSE at
root. Publish it as the existing default-identifier APP, `qortal://APP/NodeFM/`.
The source ZIP contains the release commit, documentation and a file checksum
snapshot. See [release notes](docs/RELEASE-NOTES-RC10.md) and
[owner acceptance](reports/QORTAL-RC10-ACCEPTANCE.md).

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

## New in RC.10

- the radio starts without long waits, continues while a track downloads and
  opens from the last known station data;
- playlists open quickly, and the Hub account is asked for only when needed;
- track length is measured from the file;
- a program without a lineup no longer silences the station;
- scheduled programs can keep the playlist order, and **Put on Air** sets a
  playlist version as the default rotation;
- a station change can no longer erase the previous one from the same browser.

Details, checks and limits: the 2026-12-13 and 2026-12-14 reports in
[docs/claude](docs/claude/).

## After RC.10 (not released yet)

- the next track starts without a gap, and the end of the previous one fades out;
- station jingles between the songs (Station settings);
- **Recently Played** on the radio page;
- program times on the listener's own clock, with the station time below;
- tracks and playlists without a cover show the station picture.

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
