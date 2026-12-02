# Photobooth progress ledger

**Snapshot:** 2026-12-02 · code `16be8e1` · **This file records reality, not intent.**

[Feature matrix](FEATURE_STATUS_MATRIX.md) · [MVP scope](MVP_SCOPE.md) · [Roadmap](MASTER_ROADMAP.md) · [Vision](PRODUCT_VISION.md) · [Workflow](DEVELOPMENT_WORKFLOW.md)

The matrix answers *what exists against the spec*. The roadmap answers *in what order*.
This file answers the only question a new session needs: **where are we right now, what is the next slice, and what proved the last one.**

---

## 1. Rules for this file

1. **No "done" without evidence.** Every status change cites a commit + a command result + a date. An agent's summary is not evidence.
2. **Never delete a failed attempt.** Record it; the dead end is the expensive knowledge.
3. **One slice, one commit.** A row may only move after that slice is manually accepted.
4. **Deferred ≠ incomplete.** Section 6 rows of the matrix are out of scope and are excluded from every counter below.
5. **Counts are not a completion percentage.** A verified helper and a missing device journey are not interchangeable. Report counts; do not invent a score.

Status vocabulary is the matrix's, deliberately unchanged: **A** verified · **B** implemented, not fully verified · **C** partial · **D** absent.

---

## 2. Current position

| Field | Value |
| --- | --- |
| Launch definition | [MVP_SCOPE.md](MVP_SCOPE.md) — proposal awaiting your approval |
| Last shipped capability | P4-lite editor preview: live twelve-photo strip preview (`16be8e1`, 2026-12-02) |
| Active phase | **P4-lite — shared editor** (draft presets and a fixed vertical strip preview landed in source; no lock, no renderer) |
| Active slice | **P4-lite preview landed** in `16be8e1` — current draft settings rendered over the twelve cached photos |
| Next slice | **P5-lite** — host lock, then a client canvas render with PNG download and share fallback |
| Blocked / waiting on you | Migration 009 unapplied to any live database; no test output recorded for `16be8e1` (including the new strip-preview suite); manual two-device run still outstanding |
| Working tree | Clean at `16be8e1`; this ledger edit is the only uncommitted change |

Fresh checks from the 2026-11-28 snapshot, before `0711dc8`. Tests were not recorded for `0711dc8`:

| Check | Result |
| --- | --- |
| `npm run test:capture` | 43 groups pass (13 capture + 30 gallery) |
| `node scripts/test-webrtc.mjs` | 10 groups pass |
| `node scripts/test-webrtc-origin.mjs` | 14 groups pass |
| `node scripts/test-room-admission.mjs` | 25 groups pass |
| `node scripts/test-room-request-security.mjs` | 38 groups pass |
| `npx --no-install tsc --noEmit --incremental false` | pass |
| `npm run lint` | 0 errors, 156 warnings (baseline, not a clean result) |
| `npm run build` | **not run** in this snapshot |

For `1e9e497` only `node scripts/test-capture-composition.mjs` was rerun: **14 groups pass, 2026-12-01**. That suite's own footer states it exercises SQL text patterns and mocked route calls — no Postgres, no browser. The other suites and `tsc`/`lint`/`build` were not rerun for this commit.

For `69eb1bd` **no test output was recorded**, in the commit or by you. `scripts/test-capture-composition-client.mjs` (465 lines) is wired into `npm run test:capture` in `package.json`, but its own footer says it covers "Node helpers, mocked hook requests/timers and static markup only; no Postgres or browser execution." Until it is run, its checks are unverified.

For `16be8e1` **no test output was recorded**, in the commit or by you. `scripts/test-capture-strip-preview.mjs` (273 lines, 7 checks) is wired into `npm run test:capture` in `package.json`, and `scripts/test-capture-composition-client.mjs` was updated only to mock the new imports. The new suite's footer states "Node helpers, static markup and mocked visibility/callbacks only; no browser, Postgres or Storage execution." `tsc`, `lint`, `build` and the other suites were not rerun.

Everything above is isolated Node/contract level. **No live Postgres, Storage, TURN, proxy or physical-device acceptance exists for this snapshot.**

---

## 3. Counter (derived from the matrix)

Run `npm run progress` (or `node scripts/progress-report.mjs`) to regenerate. Do not hand-edit these numbers.

| Scope | Total | A verified | B implemented | C partial | D absent |
| --- | --- | --- | --- | --- | --- |
| All in-scope requirements (§1–§5) | 101 | 6 | 47 | 17 | 31 |
| Launch-essential (`L…`) only | 84 | 6 | 47 | 17 | 14 |

By area (in-scope rows only):

| Area | Total | A | B | C | D |
| --- | --- | --- | --- | --- | --- |
| 1. Entry, rooms and access | 18 | 0 | 10 | 1 | 7 |
| 2. Camera, capture and transport | 18 | 2 | 12 | 1 | 3 |
| 3. Gallery, persistence and collaboration | 21 | 2 | 12 | 1 | 6 |
| 4. Editor, preview, download and sharing | 22 | 0 | 7 | 5 | 10 |
| 5. UX, security and operational readiness | 22 | 2 | 6 | 9 | 5 |

**Honest reading:** the capture → gallery pipeline exists end to end in source, and a shared composition draft now has a schema, a revision-checked GET/PUT, a gallery editor that saves background, frame, filter and caption with Saved / Not saved / conflict feedback, and a live preview of all twelve photos in a fixed vertical strip. That preview is CSS over signed preview URLs, not a renderer. Nothing downstream of it exists: no photo selection or ordering, no renderer/export, no lock action, no retention/cleanup. Entry is still the weakest launch surface.

---

## 4. Launch-blocking gaps (MVP-scoped)

Cut items are deliberately absent. Read [MVP_SCOPE.md](MVP_SCOPE.md) §3 before proposing any of them.

### P1-lite — entry honesty
- [x] Cryptographic room-code RNG (`randomInt`) — `c17e9ea`
- [x] Origin / content-type / body-size / field-allowlist protection on room mutations — `c17e9ea`
- [x] Copy room code control with manual fallback
- [x] Truthful landing copy (landing and room now match shipped behavior)
- [ ] *(cut)* invite URL, distributed rate limits, cookie-replacement warning

### P2-lite — one real journey
- [ ] Create → join → capture → gallery on a real phone + desktop; fix what actually breaks
- [ ] Expired room and third-browser denial
- [ ] *(cut)* staging matrix, deployed migration audit, load benchmarks

### P3-lite — one shared draft
- [x] `capture_compositions` row: session unique, `config` jsonb, `revision`, `locked_at` — `1e9e497`
- [x] GET/PUT with revision check, initialize-once — `1e9e497`
- [x] Saved / Not saved / conflict notice — `69eb1bd`
- [ ] *(cut)* item table, request receipts, CAS replay machinery

### P4-lite — shared editor
- [x] Reuse classic filters/backgrounds/frames/caption over all twelve photos — `16be8e1` (CSS preview, not the export render; tests not run)
- [x] Fixed vertical strip; no drag, resize, layers, or layout selector — `16be8e1`
- [ ] *(cut)* themes, favourites, free stickers, undo/redo

### P5-lite — lock and output
- [ ] Host lock; guest read-only final
- [ ] Client canvas PNG at a fixed export size; native share with download fallback
- [ ] *(cut)* print certification, view-only public links, QR

### P6-lite — retention
- [ ] One cleanup query on a daily `pg_cron` job
- [ ] Copy says "expires" until deletion is actually observed
- [ ] *(cut)* CI pipeline, readiness dashboard, deletion SLA

---

## 5. Phase ledger

| Phase | State | Evidence |
| --- | --- | --- |
| P0 scope/evidence | Docs delivered; MVP scope proposed — **awaiting your approval** | `73708b3`, this snapshot |
| P1-lite entry honesty | **In progress** — P1a landed | `c17e9ea` + 63 isolated groups |
| P2-lite one real journey | Not started | — |
| P3-lite shared draft | **In progress** — schema, GET/PUT and gallery draft editor landed; no lock, no renderer | `1e9e497` + 14 isolated groups; `69eb1bd` untested |
| P4-lite shared editor | **Landed in source, unverified** — classic presets and a fixed vertical twelve-photo preview; no lock/render (P5) | `16be8e1`; tests not run, no browser |
| P5-lite lock + output | Not started | — |
| P6-lite retention | Not started | — |
| P7 extras | Not planned for v1 | — |

---

## 6. Matrix corrections

Applied 2026-11-28 with fresh evidence. The matrix is no longer stale for these rows:

| Matrix row | Was | Now |
| --- | --- | --- |
| Cryptographically generated discovery codes | D | **B** — `randomInt`, code space still ~9,000 |
| Uniform mutation origin/body/header protection | C | **B** — applied to room mutations; proxy unverified |
| Create/join rate limits and resource quotas | D | D — still absent; cut for v1 |
| Fresh automated counts | 67 groups | **130 groups** (43 + 10 + 14 + 25 + 38) |

Remaining known gap: no row records the P1a request-size budgets as distinct from rate limits. Do not conflate them.

---

## 7. Session log (newest first, append-only)

```
2026-12-02  16be8e1  feat(capture): add live strip preview to the shared draft
  P4-lite: src/lib/capture-strip-preview.ts maps the four filters to the
  classic CSS values, the three frames to preset gap/inset/footer/border
  tokens, and slot labels to capture order plus snapshot participant labels;
  it also normalizes caption whitespace and picks the caption color.
  composition-strip-preview.tsx renders the twelve cached photos as a fixed
  vertical figure, gates image src on IntersectionObserver (scroll/resize
  fallback) demand, shows Loading / unavailable placeholders with per-photo
  retry, and drops entries past their TTL against the server clock.
  composition-draft.tsx mounts it inside the draft panel, two columns from
  880px; capture-gallery-client.tsx ref-counts gallery and strip visibility so
  one view cannot cancel the other's demand. package.json adds
  scripts/test-capture-strip-preview.mjs (7 checks) to test:capture;
  test-capture-composition-client.mjs only updated its mocks. Tests not
  recorded in this commit: neither the new suite nor the full capture suite
  was reported as run, and the new suite itself states Node helpers, static
  markup and mocked visibility/callbacks only — no browser, Postgres or
  Storage. tsc, lint, build and the other suites were not rerun. Matrix moved
  the unified composition editor row C→B and corrected its "no live preview"
  boundary; §4 ticked both P4-lite items at CSS-preview fidelity. No unrelated
  work bundled.

2026-12-02  69eb1bd  feat(capture): add client composition draft editor
  P3-lite B: src/lib/capture-composition-client.ts builds a draft from the
  server snapshot, detects dirtiness, builds the PUT body with
  expectedRevision, validates the caption and parses the 200 / 409
  revision_conflict / locked / not-ready replies; use-capture-composition.ts
  loads the draft from the gallery, saves only on request, adopts the
  conflict revision/config on "load latest", and stops on room access loss
  or deadline. composition-draft.tsx + .module.css render background, frame,
  filter and caption controls with Loading draft / Saving / Saved / Not
  saved / Conflict notices; capture-gallery-client.tsx mounts it inside the
  keyed session fragment. package.json adds scripts/test-capture-composition-client.mjs
  to test:capture. Tests not recorded in this commit: the new 465-line suite
  has not been reported as run, and its footer states Node helpers, mocked
  requests/timers and static markup only — no Postgres, no browser. tsc,
  lint, build and the other suites were not rerun. Matrix moved render-config
  and conflict rows C→B, editor and collaborative-state rows D→C, and
  rewrote the "no UI writes" boundary on the persisted-composition row. No
  unrelated work bundled.

2026-12-01  1e9e497  feat(capture): add shared composition draft with revisions
  P3-lite A: migration 009 adds capture_compositions (session_id PK,
  config jsonb, revision >= 1, locked_at, RLS, service-role-only
  load_/save_capture_composition RPCs) and GET/PUT
  /api/rooms/[code]/capture-session/composition does capability check,
  16 KiB bound, field allowlist, initialize-once and expected_revision
  conflict returning 409 with the current revision/config. No UI, no
  item table, no receipts, no lock action. Migration 009 is NOT applied
  to any database. Verified: node scripts/test-capture-composition.mjs,
  14 groups pass (2026-12-01) — SQL text patterns and mocked Supabase
  calls only, no Postgres or browser. tsc, lint, build and the other
  suites were not rerun; npm run test:capture now includes this suite
  but its combined result was not executed. No unrelated work bundled.

2026-11-29  0711dc8  feat(rooms): add room code copying and show local expiry
  P1b-lite: copy button with selectable fallback and aria-live feedback,
  local deadline in the room code card, landing copy rewritten to six
  synchronized moments / twelve photos / classic four-photo editor / 30-minute
  rooms. No API, schema, or auth changes. Physical clipboard and AT checks
  still pending. Commit bundled docs/tooling and supabase/.temp/cli-latest;
  keep future slices single-purpose.

2026-11-28  Right-sized scope + progress agent
  Added MVP_SCOPE.md (cut list awaiting your approval), .opencode/agents/progress.md,
  /next command, and npm run progress. Corrected two stale matrix rows.
  No application code changed. Next slice: P1b-lite copy code + truthful copy.

2026-11-28  Progress baseline
  Created this ledger + scripts/progress-report.mjs. No source changes.
  Verified: 130 isolated groups pass, tsc pass, lint 0/156, build not run.
  Recorded stale matrix rows (§6). Next slice: P1b-lite.

2026-11-24  c17e9ea  fix(rooms): harden admission and mutation request security
  P1a: crypto RNG, shared request-security helper, admission retry/collision
  handling, tests for admission + request policy. Distributed rate limits and
  IP admission enforcement remain BLOCKED on production IP/secret evidence.

2026-11-24  73708b3  docs: add project reassessment and phased roadmap
  Five planning documents; no implementation. Stopping point recorded.

2026-11-09  a25138c  feat: implement shared synchronized photo gallery
  Read-only twelve-photo gallery, protected previews, resume/handoff.
  Gallery remains camera-free by design.

2026-11-04  a84f1cb  feat: implement synchronized six-moment capture
  Six paired moments, common-deadline scheduling, missing-side recovery.
```

---

## 8. The ritual (do this, not more documentation)

**Session start**
1. Read this file, then `git log --oneline -5`, then `git status --short`.
2. Confirm the "Active slice" line still matches reality; if not, fix this file first.
3. State the slice contract from [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md#before-every-implementation-request).

**Ask the auditor instead of re-reading everything:** run `/next` (agent `.opencode/agents/progress.md`). It reads the ledger, MVP scope, matrix and git state, flags drift, and prints one paste-ready prompt for a fresh Build tab. It cannot edit or commit.

**Commit and record with two commands:** after the build agent reports, run `/ship` (agent `.opencode/agents/ship.md`). It reads `git status`, separates source from docs and from files that must never be committed, and prints one `git add` / `git commit` / `git push` block with the exact paths. Then run `/record` with no argument (agent `.opencode/agents/scribe.md`); it records HEAD in the matrix and ledger and prints the docs commit block. Neither agent can stage, commit, or push.

**Session end (before you close the chat)**
1. Update the matrix rows the slice actually changed — with the date and the command that proved it.
2. Append one session-log entry: what shipped, what failed, what is blocked.
3. Move the "Active slice" / "Next slice" lines.
4. Run `node scripts/progress-report.mjs` and paste the new counts if they moved.

**Weekly**
1. Rerun the full isolated suite + tsc + lint; record real numbers, including failures.
2. Pick the next slice from the roadmap's dependency order, not from what is fun.
3. If a phase has been "in progress" for two weeks without a moved row, the slice was too big — split it.

**When to distrust this file:** if a row says B/A and no commit hash and command result are next to it, treat it as C.
