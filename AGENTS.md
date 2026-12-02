# NodeFM — Qortal port

Working repository: https://github.com/iffinland/NonStopPlay-Stream-NodeFM

The Qortium upstream https://github.com/iffinland/nodefm-station is read-only.
Never push to it. Preserve this target repository's Git history.

Read `docs/QORTAL-PORT-AUDIT.md` before porting. The copied Qortium
specifications describe upstream behavior; they do not override this project's
Qortal scope or the owner's current instructions. References to the owner's
local Qortium workspace are historical, not prerequisites for working here.

Preserve the deterministic timeline, scheduling, player and domain model.
Replace platform boundaries using verified Qortal contracts. Do not restore the
old target implementation as the architecture foundation.

Keep work reports in `reports/`; durable specs/operator documentation in `docs/`.
Claude-generated audits and analysis reports go in `docs/claude/`.
Inspect Git status and relevant build/tools before each phase. Run meaningful
affected tests and required build, lint and formatting checks.

Owner authorization (2026-12-02): commit and push to the working repository
`main` branch are allowed for normal development iterations and documentation,
without a separate per-commit approval. Commit messages must be clear and
scoped. Do not commit secrets, local `.env` files, or generated build output.

Deliver test ZIPs for owner runtime verification of conversion iterations.
Final main publication of a release, tags, GitHub releases, deployment and QDN
transactions still require explicit owner authorization. The initial import and
audit were authorized separately; that does not authorize releasing an untested
conversion.

Release descriptors under `.github/releases/` trigger the repository's release
workflow on main. Change/add them only for an explicitly owner-authorized release.
The accepted runtime archive is a release input; preserve its tested bytes.
Normal implementation/documentation changes do not authorize a descriptor update.
