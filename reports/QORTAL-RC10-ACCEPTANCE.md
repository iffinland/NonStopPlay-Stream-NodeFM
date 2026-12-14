# RC.10 acceptance and release checkpoint

Date: 2026-12-14. Version: `0.1.0-qortal-rc.10`.

The owner tested the archive below in Qortal Hub, confirmed that everything works
and asked for the common release package to be prepared. Publication (push, tag,
GitHub release, QDN) needs a separate authorization and is not recorded here.

## Accepted runtime

- Tested as: `nodefm-before-release-9760ec0-test.zip`, built from `9760ec0`.
- Release filename: `NodeFM_0.1.0-qortal-rc.10.zip`, the same bytes.
- Size: 313,216 bytes.
- SHA-256: `3bf53b4b815ed95cbbcf0c9689f1d4481e34d0c83e21be9c79361cbcd43d3be0`.

Only the version number and documentation changed after `9760ec0`. The version is
not part of the built files, so the rebuilt application must match the archive;
`scripts/package_release.py` checks every file.

## Scope

All work after RC.9: the fixes of 2026-12-02 and the stages of 2026-12-13 and
2026-12-14. Each has a report in [docs/claude](../docs/claude/).

The owner tested each stage in Hub. Automated tests use controlled fixtures and
send no QDN publication, Chat message or payment. Android background playback is
outside the accepted scope.
