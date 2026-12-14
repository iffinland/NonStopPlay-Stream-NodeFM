# RC.11 acceptance and release checkpoint

Date: 2026-12-14. Version: `0.1.0-qortal-rc.11`.

## What the owner tested

The owner tested `nodefm-transitions-jingles-bbf356b-test.zip` in Qortal Hub and
confirmed that everything works: transitions, jingles, Recently Played, local time
and the station picture.

## What was not tested in Hub

The separation of songs by the same artist was added afterwards (`ae5eecd`). The
owner asked for this function and instructed that RC.11 be released directly after
it, without another Hub test. It has automated tests. The released build was also
opened once in headless Chrome, read-only: the live track played.

## Released runtime

- Filename: `NodeFM_0.1.0-qortal-rc.11.zip`, built from `ae5eecd` with Node 24.
- Size: 331,319 bytes.
- SHA-256: `bdb56558e880117ca250430238cff75cb93bacb71e57ab4925f8ed606567ca02`.

`scripts/package_release.py` compares every rebuilt application file with it.

The owner created the station picture in GIMP and allowed its publication.

Automated tests send no QDN publication, Chat message or payment. The QDN
publication of the APP is signed by the owner in Hub and is not recorded here.
