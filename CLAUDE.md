# CLAUDE.md

This file gives Claude Code project-specific guidance. The full rules live in
AGENTS.md; read it first and follow it. This file only adds practical notes.

## Read first

- AGENTS.md (workflow, owner-authorization rules, release constraints)
- README.md (current accepted release: 0.1.0-qortal-rc.9)
- docs/QORTAL-PORT-AUDIT.md before any Qortal-related change

## Commands

- Install: `npm ci`
- Test: `npm test` (vitest, 119 files / 993 tests as of RC.9)
- Build: `npm run build` (tsc -b + vite build)
- Lint: `npm run lint`
- Format check: `npm run format:check`

Run the affected tests plus build, lint and format checks before reporting work done.

## Git

- Commit and push to `main` are authorized for normal development work (see AGENTS.md).
- Never push to the upstream repo https://github.com/iffinland/nodefm-station.
- Do not commit `.env` files, credentials, or build output (`dist/`).
- Tags, GitHub releases, and deployment still need explicit owner approval.

## Where things go

- Claude-generated audits and analysis reports: `docs/claude/`
- Other work reports: `reports/`
- Durable specs and operator docs: `docs/`
- Do not add new top-level files without asking.

## Hard rules

- Do not edit `.github/releases/` descriptors; they trigger release workflows.
- Do not publish to QDN, send payments, or post Chat messages; tests must not do
  live publication, payment, or Chat.
- Keep the accepted runtime archive bytes intact; do not rebuild or replace them.

## Architecture guardrails

- Preserve the deterministic timeline, scheduling and player model.
- Platform boundaries use verified Qortal contracts (bridge, QDN, Hub approvals).
- Do not restore the old Qortium implementation as the foundation.

## Known oddities

- `src/audio/AudioEngine.ts.bak` is a backup file; do not treat it as current code.
