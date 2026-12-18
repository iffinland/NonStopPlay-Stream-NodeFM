# RC.12 acceptance and release checkpoint

Date: 2026-12-18. Version: `0.1.0-qortal-rc.12`.

## What the owner tested

The work was built in six rounds on `feature/layout-themes`. The owner tested a
ZIP of each round in Qortal Hub and reported every round as passed:

| Round | Commit    | Content                                                                  |
| ----- | --------- | ------------------------------------------------------------------------ |
| 1     | `66a184a` | wider layout, light/dark theme, countdown to the next program            |
| 2     | `79084ff` | ON AIR row, notices beside the song, Request Show limit, blocked senders |
| 3     | `c148e52` | Add Tracks filters, Newest first, version rows                           |
| 4     | `6f495cb` | header, 500 MiB uploads, deleting playlists                              |
| 5     | `6376773` | playlist covers, Bulk Import clean-up, limits, countdown text            |
| 6     | `477120f` | Schedule page, My Likes, downloads, notices scroll, light effects        |

The last test (round 6, 2026-12-18) used
`nodefm-schedule-likes-effects-477120f-test.zip`; the owner's answer was
"Runtime test passed, kõik töötab". That archive is the released runtime,
unchanged. The release merge `28f198e` has the same tree as `477120f`; the
version change that follows touches only package metadata and documentation.

## Released runtime

- Filename: `NodeFM_0.1.0-qortal-rc.12.zip`, built from `477120f` with Node 26.
- Size: 368,433 bytes.
- SHA-256: `f0c6870408bdc7bb5ee9636d18ed51576adc88784bd4ef21702196a135909c7c`.

`scripts/package_release.py` compares every rebuilt application file with it.

Automated tests send no QDN publication, Chat message or payment. The QDN
publication of the APP is signed by the owner in Hub and is not recorded here.
