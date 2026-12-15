# 2026-12-15: wider layout, light/dark theme, countdown to the next program

Owner request (2026-12-15): the add-tracks panel is too small; Library and
Playlists leave half the screen empty; review all views; add a light, dark and
automatic theme (light must be a soft, matte blue tone, not white) for the
public and admin pages; show the time left until the next program.

## Changes

- **Theme.** Every hard-coded color in `src/index.css` now uses a token.
  `:root` holds the dark theme (unchanged look); `:root[data-theme='light']`
  holds a matte blue-grey light theme (background `#d3dfe7`, cards `#e2eaf0`,
  text `#13243a`, darker accents for contrast). Translucent fills use
  `rgba(var(--nf-*-rgb), alpha)` channels. `src/features/theme/` keeps the
  choice (`nodefm.theme` in localStorage: auto, light, dark), applies it to
  `<html data-theme>` before the first paint and follows the system setting on
  Auto. The Auto / Light / Dark switch is in the public header and at the
  bottom of the admin sidebar; both share one value.
- **Widths.** Public pages 1040px → 1360px, admin 960px → 1680px. The admin
  sidebar stays in view while the page scrolls.
- **Radio.** Coming Up and Recently Played sit side by side when there is room.
- **Library.** Cards with the buttons under the details; three per row at
  1600px.
- **Admin Playlists.** Cards in columns, with the playlist cover.
- **Playlist editors (admin and My Playlists).** The 300px scroll box is gone.
  From 1100px, while adding, the library is on the left at full height and the
  playlist is on the right and stays in view.
- **Forms.** Submit Music uses two columns from 900px. Station Settings puts
  Station Notices beside the form from 1280px.
- **Upcoming Schedule.** The first program that has not started shows
  `Starts in h:mm · N min` (rounded up to the minute; date and times in the
  tooltip). `pickUpcomingPrograms` and `formatTimeUntil` in
  `src/utils/listenerTime.ts`. When every program has ended, the list says
  "No scheduled programs available." instead of showing an empty list.

No data, timeline, scheduling or player logic changed.

## Checks

- `npm test`: 1236 tests in 152 files pass (new: `theme.test.tsx`,
  `upcomingScheduleCountdown.test.tsx`, countdown cases in
  `listenerTime.test.ts`). `tsc -b`, ESLint, Prettier, `git diff --check` and
  `npm run build` are clean.
- Headless Chrome at 1600px and 390px, through a GET-only proxy to the owner's
  node, with all signing and publishing requests blocked: every public and admin
  page, both themes, the editor with Add Tracks open and the track edit modal.

## Not checked

- Hub itself, phones, and the countdown with a real scheduled program (there
  was none on the station; covered by tests).
