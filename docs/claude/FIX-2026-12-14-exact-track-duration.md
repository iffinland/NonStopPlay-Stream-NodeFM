# Exact track length, 2026-12-14

Branch `fix/exact-track-duration`, code commit `dd35884`, on top of
`fix/open-audit-findings`. Local only: nothing was pushed or published.

## Problem

The station timeline trusts the stored track length. Two ways of adding a track
could store a wrong one for variable bitrate MP3 files without a frame count in
the header:

- Adding a track from QDN used the browser's own value first, which is an
  estimate for such files.
- Upload, bulk import and listener submissions used music-metadata, which
  assumes a constant bitrate when the first frames look alike. A quiet intro is
  enough for that.

## Change

- `src/utils/mp3FrameDuration.ts` counts the frames of an MP3 whose header does
  not state the frame count. A stated count is still trusted.
- `src/utils/fileAudioDuration.ts` is the one measurement all four flows use.
- Adding from QDN downloads and measures the file first, up to 64 MiB and 60
  seconds. Otherwise the browser's value is used and the form asks the
  administrator to check it.

B-11 of the 2026-12-02 audit (replace the parser with the browser's value) is
closed as rejected: it would have spread this error to every flow.

## Checks

Files generated with FFmpeg: 20 s of silence, then 100 s of noise (120 s).

| File                               | Before  | After   |
| ---------------------------------- | ------- | ------- |
| MP3, variable bitrate, no header   | 354.0 s | 120.0 s |
| MP3, 22 kHz, variable, no header   | 590.9 s | 120.1 s |
| MP3, variable bitrate, with header | 120.0 s | 120.0 s |
| MP3, constant bitrate, no header   | 120.0 s | 120.0 s |
| AAC, M4A, FLAC, Opus               | 120.0 s | 120.0 s |

"Before" is music-metadata with full duration scanning, as used by upload.

1175 tests in 142 files, type check, ESLint, Prettier and the build pass.
Not tested: Hub, a phone, and publishing a track.

## Not changed

Tracks already in the library keep their stored length. Whether any of them is
wrong has not been checked.
