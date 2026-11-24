# Photobooth development workflow with OpenCode

**Date:** 2026-11-10 · **Status:** recommended execution contract; no implementation/commit/deployment authorized here.

[Reassessment](PROJECT_REASSESSMENT.md) · [Vision](PRODUCT_VISION.md) · [Roadmap](MASTER_ROADMAP.md) · [Feature matrix](FEATURE_STATUS_MATRIX.md)

## 1. Work one accepted slice at a time

Use OpenCode to inspect, propose, implement narrowly, verify and hand off—not to run the entire roadmap unattended. Prefer small capability/security/journey slices over a large “finish M4” instruction.

1. **Inspect current reality.** Read relevant specifications, confirmed decisions, current source and latest migrations; check working-tree state. Do not trust this roadmap as a substitute for changed code/deployed evidence.
2. **Agree the exact slice.** State objective, existing behavior, proposed change, exclusions, affected files, database/config/deployment needs, risks and tests. Obtain approval before writing implementation.
3. **Implement only that slice.** Preserve naming/style/patterns. Avoid unrelated refactors, formatting, dependencies, skill updates and original-spec rewrites. Reuse tested boundaries; do not copy whole controllers across classic/synchronized flows.
4. **Run focused automated checks.** Read test scripts first, run relevant existing/new tests and type/lint/whitespace checks. Use actual SQL/API/browser/device tests where the changed boundary needs them.
5. **Manually test affected journeys.** Record environment/scenarios and limitations. A user physical-device acceptance step may still be outstanding even when agent checks pass.
6. **Report evidence and changes.** List changed files, migrations, applied/not applied status, config/deployment requirements, commands/results, manual observations and blockers.
7. **Await user manual acceptance.** No automatic next phase, staging, commit, push, migration execution or release.
8. **Make a small commit only when explicitly requested.** Stage only accepted paths; keep unrelated user work untouched. Push and deploy are separate approvals.

## 2. OpenCode usage

The [OpenCode V2 agents guide](https://opencode.ai/docs/agents), consulted 2026-11-10, describes **Plan** as read-oriented (normal project files are not editable; shell permissions still apply) and **Build** as implementation-capable. Use Plan for discovery/approval and a narrowly instructed Build session for authorized implementation. Do not assume choosing Plan makes every shell command read-only, or that choosing Build grants permission for deployment/commits.

If a planning deliverable must be written into this repository, explicitly authorize only its named paths; Plan's own plan files are not automatically permission to edit ordinary project docs. No `.opencode/` agent/config/permission files are created by this task. Future configuration changes need their own approval and current V2 documentation; don't copy legacy permission syntax into the project.

Keep one primary agent/session responsible for a slice. Delegate to an Explore/General/reviewer subagent **only if the user or applicable project instructions explicitly request delegation**. Independent read-only review may help an approved risky SQL/export slice, but agents start with fresh context and need the contract/baseline/exclusions; no parallel writers to the same files or production systems. No delegation was used for this reassessment.

### Before every implementation request

Record:

```text
Phase/slice:
Approved objective:
Current source behavior and evidence:
Confirmed decisions / proposed choices:
Allowed paths and explicit exclusions:
Database migration plan (none, or exact additive changes):
Environment/config/dependency/deployment permissions:
Automated tests and manual acceptance scenarios:
Risks/blockers and stop conditions:
```

This is the task contract, not authorization to implement all phases. Reinspect migration order and code after a pause, handoff or intervening user changes.

## 3. Scope and working-tree hygiene

- Start with non-destructive `git status --short` and relevant diffs. Treat unfamiliar changes as user work; inspect before touching. Record baseline paths so final scope can be compared.
- Reassessment baseline: modified `supabase/.temp/cli-latest`; untracked `docs/reconstruction/M4_ARCHITECTURE.md`, `M4_ASSESSMENT.md`, `M4_FEATURE_MATRIX.md`. Preserve these and any new intervening user changes. They are not cleanup targets.
- For the current planning task, the only new files allowed are the five named `docs/project-roadmap/` documents. No implementation, schema/config/dependency/environment/deployment/staging/commit/push changes.
- Never use `git reset --hard`, `git checkout --`, broad recursive removal, `git clean`, blanket staging, or “restore generated files” to discard work you did not make. Do not change Supabase CLI temp state through unsolicited DB commands.
- Build/dev/test commands can write artifacts or contact live services. Inspect before execution and obtain relevant permission. No installations/updates or credential-file reads just because they make validation convenient.
- Do not rewrite original `docs/PRODUCT.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md` or reconstruction history as a side effect. Approved planning baselines can record superseded assumptions without deleting the source of intent.
- If the existing code contradicts the contract, report it and propose a targeted change; stop if it affects authority, retention, data remediation or product scope.

## 4. Verification ladder

State the highest level actually reached. Do not label a mocked route test as live integration or Chromium viewport emulation as physical mobile acceptance.

| Level | Evidence | Limits |
| --- | --- | --- |
| Source/spec inspection | Current handlers/components/migrations and exact missing behavior | Does not prove runtime, deployment or accepted UX. |
| Isolated helper/contract tests | Existing Node scripts/fixtures/VMs and source/SQL-pattern assertions | Do not execute Postgres grants/RPCs, private Storage, TURN or hardware. |
| Type/lint/build | Static checks and approved production compilation | Not a user journey, privacy or device pass. Build is artifact-writing. |
| Real DB/API/Storage integration | Authorized disposable staging with actual roles/capabilities/migrations/object bytes | Does not prove camera/browser/filter/download behavior by itself. |
| Rendered browser | Actual UI/DOM/network/console/decoding, explicit fixtures versus live responses | Browser engine/viewport/network scope must be recorded; emulation has limits. |
| Physical two-device journey | Genuine cameras/networks/permissions/actual saved file, separate A/B identities | Record devices/engines and untested combinations; no universal success claim. |
| Operational acceptance | Repeated cleanup runs/retries/orphans/alerts and release/runbook rehearsal | DB row disappearance alone is not Storage-byte deletion or an SLA. |

### Established automated commands

```text
npm run test:capture
node scripts/test-webrtc.mjs
node scripts/test-webrtc-origin.mjs
npx --no-install tsc --noEmit --incremental false
npm run lint
git diff --check
```

Use focused additional tests for changed boundaries. Fresh reassessment results: capture **43 groups** (13 synchronized + 30 gallery), WebRTC **10**, origin **14**; typecheck passed; lint **0 errors/156 warnings**. These are a baseline, not ongoing passes after changes. Most lint warnings belong to bundled skill scripts; do not spend an application feature phase refactoring them. No new app warnings should be introduced without an explained disposition.

`npm run build` is an implementation/release gate in an approved writable environment, not a planning-only requirement. It was **not** rerun in this reassessment; the historical M4.1 build pass must remain labelled historical. If a test cannot run without authorized external access or installed tooling, report the exact blocker—do not install, migrate or relax security silently.

### Minimum journey regressions by change type

| Change | Required affected-journey tests |
| --- | --- |
| Entry/admission/request policy | Create/manual/link join, repeat/resume, full/expired/third browser, origin/body/quota failure, failed join preserves cookie, cross-room confirmation and existing content denial. |
| Capture/signaling/lease/image ingestion | Both physical members, six verified pairs, malformed/oversized sources, response loss/missing-side retry, lease turnover, TURN/networks/visibility and post-lock expiry/end races. |
| Gallery/URL/recovery | Exactly twelve canonical sources, camera-denied resume/deep-link, URL expiry/per-photo retry, dropped hints/BFCache/session change, ended reads and terminal expiry/cookie loss cleanup. |
| Shared composition/controls | One draft, concurrent/same-member-tab changes, CAS/conflict/replay, missed events/fallback polls, unsaved/acknowledged state, template/Unicode/decoration bounds, no camera/favourite prerequisite. |
| Lock/output | Host/guest/foreign/lifecycle permissions, reviewed revision race, final immutability, actual Blob/file geometry/filter/orientation/caption parity, missing source/CORS/memory/share fallback/cancel. |
| Retention/operations | Disposable actual objects, expired/partial/orphan/superseded cases, late uploads, partial deletion/retries/manifests, no active-source deletion, cadence/backlog/alerts and truthful copy. |
| Any room/editor/lifecycle change | Classic four-photo capture/review/retake/publication/presets/host pin/actual export/share/ended behavior; synchronized source/context must remain separate. |

Accessibility is part of every affected UI slice: keyboard/labels/focus/dialog return, screen readers, contrast, 44px targets, 320px reflow, genuine browser zoom, landscape/keyboard/safe areas, reduced motion and forced colors. Keep deterministic checks separate from visual judgment; do not invent an audit score from source alone.

## 5. Database and deployment discipline

1. Treat repository migrations as desired state, not proof of deployed state. Inspect approved migration history/schema before running integration.
2. Add reviewed migrations after the current latest file; never rewrite applied 001–008 or blindly use suggested 009/010 numbers from old proposals.
3. Every SQL slice specifies tables/constraints/FKs/indexes/grants/RLS/RPCs/triggers, compatibility, transaction/lock order, idempotency, rollout and rollback/forward-fix plan.
4. New mutations derive identity inside the server/DB, lock room first, sample fresh DB time after lock, and recheck lifecycle/source eligibility. Test actual roles/concurrency; source regex tests do not execute SQL.
5. Audit before adding complete-attempt uniqueness. Duplicates cause a stop/report/explicit remediation decision, not silent deletion or “take latest.”
6. Keep browser table/function grants closed and Storage private. Changes needing wider access, decoder dependencies, provider services, CI, scheduler configuration or credentials require explicit approval.
7. “Migration created” and “migration applied” are different handoff facts. State target environment and exact application outcome; no production SQL/storage deletes or real-photo testing without clear authorization.
8. Cleanup deletes through Storage API with retryable manifests before metadata loss; SQL cascade alone is not deletion. Do not promise a physical deletion deadline until scheduled retries/orphan cases are observed.
9. Deployment is separate from implementation acceptance. Document required env names/configuration without secret values, migration sequence, TURN/proxy/Storage checks, build, retention job, rollback and acceptance owners.

## 6. Prompt templates

### Inspect and plan a slice

```text
Inspect Photobooth for roadmap P1a only. Read the approved roadmap/vision,
current create/join and room mutation handlers, origin/body guards, code
generation, tests and latest migrations. Record git baseline first.

Do not edit, install, run builds/dev servers, access live DB/production,
change config, stage, commit or push. Do not delegate unless I request it.
Propose the smallest admission/request-safety slice with exact paths,
schema/config needs, security risks, tests and unresolved decisions.
Distinguish current source from live verification. Wait for approval.
```

### Implement an approved slice

```text
Implement only the approved [phase/slice] contract below:
[Paste objective, decisions, allowed paths, exclusions and tests.]

Preserve unrelated working-tree changes and classic/synchronized separation.
No broad refactors, new dependencies, original-spec rewrites, live migrations,
environment/config changes, deployment, staging, commits or pushes unless
separately authorized. Stop if a new product/security/schema choice is needed.
Run approved focused checks and record exact results/limits.
Report changed files, unapplied migrations, deployment needs and manual
acceptance checklist, then await my acceptance. Do not start the next phase.
```

### Review and accept before commit

```text
Review only this slice's diff against its approved contract and baseline.
Check scope, authority/expiry/concurrency, private source delivery,
classic regression, UI errors/accessibility and test evidence.
Do not modify files, stage, commit or push. List findings by severity with
source references and give remaining manual acceptance steps.
```

These prompts are instructions, not a guarantee of permission enforcement; retain explicit boundaries in the active session. A commit request should name only accepted paths and a concise capability-focused message. Never bundle unrelated Supabase temp/reconstruction work into it. Push/deploy still require their own request.

## 7. Required handoff format

```text
Outcome / approved slice:
Implemented behavior and preserved boundaries:
Changed files (all paths):
Migrations (created; applied/not applied; target):
Config/dependency/deployment needs (none or exact requirements):
Automated validation (command, outcome, counts/warnings):
Manual validation (device/browser/environment/scenarios):
Not verified / blockers / known limitations:
Working-tree scope and preserved user work:
Recommended next slice:
Awaiting manual acceptance; no commit/push/deployment/next phase performed.
```

Update status matrix evidence only after a corresponding implemented boundary and dated verification. Keep original product gaps visible when approved launch scope reduces them. Do not mark a phase complete if its SQL/device/privacy gates are still unresolved; mark the deliverable implemented and acceptance pending instead.

**Current stopping point:** the five planning documents are ready for review. No implementation, migration/configuration change, staging, commit, push or deployment has been performed. Begin only after approval of scope and the first P1 slice.
