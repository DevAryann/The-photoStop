# Photobooth progress ledger

**Snapshot:** 2026-11-28 · code `c17e9ea` · **This file records reality, not intent.**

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
| Last shipped capability | P1b-lite entry honesty (`0711dc8`, 2026-11-29) |
| Active phase | **P1-lite — entry honesty** (implemented, awaiting your device check) |
| Active slice | **P1b-lite landed** in `0711dc8` |
| Next slice | **P3-lite A** — composition table + GET/PUT, no UI |
| Blocked / waiting on you | Manual two-device run; approval to add/apply migration 009 |
| Working tree | Clean |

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

Everything above is isolated Node/contract level. **No live Postgres, Storage, TURN, proxy or physical-device acceptance exists for this snapshot.**

---

## 3. Counter (derived from the matrix)

Run `npm run progress` (or `node scripts/progress-report.mjs`) to regenerate. Do not hand-edit these numbers.

| Scope | Total | A verified | B implemented | C partial | D absent |
| --- | --- | --- | --- | --- | --- |
| All in-scope requirements (§1–§5) | 101 | 6 | 43 | 16 | 36 |
| Launch-essential (`L…`) only | 84 | 6 | 43 | 16 | 19 |

By area (in-scope rows only):

| Area | Total | A | B | C | D |
| --- | --- | --- | --- | --- | --- |
| 1. Entry, rooms and access | 18 | 0 | 10 | 1 | 7 |
| 2. Camera, capture and transport | 18 | 2 | 12 | 1 | 3 |
| 3. Gallery, persistence and collaboration | 21 | 2 | 9 | 1 | 9 |
| 4. Editor, preview, download and sharing | 22 | 0 | 6 | 5 | 11 |
| 5. UX, security and operational readiness | 22 | 2 | 6 | 8 | 6 |

**Honest reading:** the capture → gallery pipeline exists end to end in source. Nothing downstream of it exists: no shared composition, no synchronized editor, no renderer/export, no retention/cleanup. Entry is still the weakest launch surface.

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
- [ ] `capture_compositions` row: session unique, `config` jsonb, `revision`, `locked_at`
- [ ] GET/PUT with revision check, initialize-once
- [ ] Saved / Not saved / conflict notice
- [ ] *(cut)* item table, request receipts, CAS replay machinery

### P4-lite — shared editor
- [ ] Reuse classic filters/backgrounds/frames/caption over all twelve photos
- [ ] Fixed vertical strip; no drag, resize, layers, or layout selector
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
| P3-lite shared draft | Not started | — |
| P4-lite shared editor | Not started | — |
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
