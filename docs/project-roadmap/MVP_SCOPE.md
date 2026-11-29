# MVP launch scope (right-sized)

**Status:** proposal — needs your yes before it replaces roadmap gates.
**Premise:** this is a personal project that should reach a normal number of users, not an enterprise launch. Engineering effort goes to the one journey users actually complete, and to not breaking it.

[Progress ledger](PROGRESS.md) · [Roadmap](MASTER_ROADMAP.md) · [Feature matrix](FEATURE_STATUS_MATRIX.md)

## 1. What "launched" means

A stranger on a phone creates a room, sends the code to a friend, both capture six moments, both see the twelve photos, one of them edits the strip, the host locks it, both download the same PNG. Then the room expires and the link fails closed.

That is the whole product. Everything below either serves that sentence or waits.

## 2. In scope for v1

| # | Capability | Done when |
| --- | --- | --- |
| 1 | Create room, share **code**, join by typing it | Two devices, no account, no invite URL needed |
| 2 | Capability auth, 30-minute absolute lifetime, private photo storage | Third browser and expired link are denied; no photo is publicly reachable |
| 3 | Six-moment synchronized capture with missing-side retry | Already built; must survive a real two-device run |
| 4 | Read-only twelve-photo gallery | Already built; correct pairing and labels |
| 5 | **One shared strip draft** — all twelve photos, fixed vertical strip, existing filters/background/frame/caption presets | Both members open the same draft; edits survive refresh; "Saved / Not saved" is visible |
| 6 | Simple save with revision check | Concurrent edit shows a conflict notice instead of silently overwriting |
| 7 | Host lock, then read-only final | Guest cannot lock or edit; both see identical final |
| 8 | Client-rendered PNG download + native share when available | Correct file on iOS Safari and desktop Chrome |
| 9 | Truthful copy + mobile-first responsive UI | Landing and room text describe the shipped flow, not a planned one |

## 3. Deliberately cut (do not build now)

| Cut | Why | Revisit if |
| --- | --- | --- |
| Invite URL / fresh-browser auto-join | Typing a 8-character code is acceptable for two friends | People actually fail to join |
| Cross-room cookie replacement warning | Rare edge case, one cookie is fine at this scale | Users report losing a room |
| Distributed rate limits / quotas | Single deployment, low traffic, capability tokens already gate access | Abuse appears in logs |
| Favourites, themes, layout selector, free stickers, undo/redo, filter intensity, text overlays | None are needed to get a strip out the door | Users ask for a specific one |
| CAS receipt tables, replay receipts, conflict-reducer machinery | A revision check + visible conflict covers two users | Real concurrent-edit bugs appear |
| CI pipeline, readiness dashboard, telemetry/funnel, load benchmarks | You deploy from one machine and read logs | You cannot tell why something failed |
| Full WCAG audit, device matrix, print-quality certification | Keyboard + labels + contrast on main flows is enough | An actual user is blocked |
| Public result link / OG preview, QR, multiple export formats, premium | Different product surfaces | After the core journey is used |
| Scheduled cleanup service | A daily `pg_cron` query is enough | Storage growth becomes real |

## 4. Right-sized engineering rules

- **No new abstraction for a second caller that does not exist.** Reuse the classic editor's presets and the existing capture/gallery helpers.
- **No table you cannot explain in one sentence.** Composition = one row per session: config JSON, revision, locked timestamp.
- **No distributed systems work for two users.** Last-write-wins plus a revision mismatch notice is correct here.
- **No process you will not run.** If you won't maintain CI, don't add CI config.
- **Honesty over completeness.** If cleanup isn't running, the copy says "expires", not "deleted".
- **Every slice still passes:** `npm run test:capture`, `node scripts/test-webrtc.mjs`, `node scripts/test-webrtc-origin.mjs`, `npx --no-install tsc --noEmit --incremental false`, `npm run lint`, `git diff --check`.

## 5. Phases, right-sized

| Phase | What it becomes | Rough size |
| --- | --- | --- |
| P1-lite | Copy-code control, truthful landing/room copy, terminal access-loss message. Invite URL only if joining by code proves painful. | 1 session |
| P2-lite | Run the real journey on your phone + one desktop, fix what actually breaks. No staging matrix, no SQL audit ceremony. | 1–2 sessions |
| P3-lite | `capture_compositions` table (session unique, `config` jsonb, `revision`, `locked_at`) + GET/PUT with revision check + initialize-once. | 1–2 sessions |
| P4-lite | Shared editor reusing classic presets, fixed vertical strip, no drag/resize/layers. | 2 sessions |
| P5-lite | Host lock + client canvas render + PNG download/share parity. | 1–2 sessions |
| P6-lite | One cleanup query + `pg_cron` daily + honest retention copy. | 1 session |
| P7 | Nothing. Ship, watch logs, then decide. | — |

## 6. The only launch gates

- [ ] Fresh phone creates a room; a second device joins with the code.
- [ ] Six moments captured by both; gallery shows twelve correct photos.
- [ ] Both open the editor; an edit survives refresh.
- [ ] A simultaneous edit shows a conflict notice, not a silent overwrite.
- [ ] Host locks; guest sees the same final and cannot edit.
- [ ] Download produces a correct PNG on iOS Safari and desktop Chrome.
- [ ] Expired room fails closed; no photo is publicly reachable.
- [ ] Landing copy matches the shipped flow.
- [ ] `npm run test:capture`, WebRTC/origin suites, `tsc`, `lint` pass.

Anything not on this list is not a launch blocker.

## 7. Decisions I need from you

1. **Approve the cut list** in §3 — especially: no invite URL, no distributed rate limits, no receipt tables.
2. **Default composition:** all twelve photos in one vertical strip, or a four-photo template? (Recommendation: all twelve — the capture flow already produces six pairs.)
3. **Retention wording:** ship "room expires after 30 minutes" now, and add "photos are deleted" only once a cleanup job actually runs? (Recommendation: yes.)
