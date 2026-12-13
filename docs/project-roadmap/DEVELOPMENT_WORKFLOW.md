# Development workflow — milestone mode

**Status:** active execution contract. Replaces the previous micro-slice workflow.
**Companion:** [MASTER_ROADMAP.md](MASTER_ROADMAP.md) · [PROGRESS.md](PROGRESS.md) · [MVP_SCOPE.md](MVP_SCOPE.md)

The goal is to finish the visual rebuild fast without breaking the capture/gallery backend. Work in **four large milestones**, not twenty small slices. Within a milestone, keep changes coherent and reviewable.

---

## 1. Before a milestone

State the contract in the chat before writing code:

```text
Milestone:            M1 / M2 / M3 / M4
Outcome:              one sentence a human can verify
Screens/files:        the exact paths you expect to touch
Reusing:              existing hooks/APIs/components
Additive backend:     none, or the exact config/migration
Explicit non-goals:   what this milestone will not build
Verification:         commands + manual scenarios
Stop and ask if:      security/authority/scope changes
```

Do not start coding until the outcome is clear. Do not expand into the next milestone.

---

## 2. During a milestone

1. **Inspect first.** Read the relevant component, hook, API and migration. Do not trust this roadmap as a substitute for current code.
2. **Keep the app working.** The camera/gallery branches must stay functional behind the new shell at every checkpoint. Never leave a screen that routes to a broken state.
3. **Reuse the backend.** Do not rewrite room admission, capture sessions, WebRTC, gallery persistence or RLS. Add only additive config fields and one migration when required.
4. **One visual language.** Use the tokens and primitives in [DESIGN.md](../DESIGN.md). Do not introduce a second button/card style.
5. **No fake actions.** Disable with `Soon` or omit.
6. **Mobile first.** Check 375px before 1440px.
7. **Small files.** Extract a component when a file grows past ~250 lines. Do not create abstractions for a single caller.
8. **No new dependencies** without explicit approval. Tailwind + CSS Modules + inline SVG only.
9. **Do not read `.env.local`** or print secrets.
10. **Do not run migrations, deploy, commit or push** without explicit instruction.

---

## 3. Verification ladder

State the highest level actually reached. A mocked route test is not live integration; a Chromium viewport is not a physical phone.

| Level | Evidence | Limit |
| --- | --- | --- |
| 0 | Type/lint/whitespace | No runtime proof |
| 1 | Isolated Node contract tests | No Postgres/browser |
| 2 | Local dev server + browser | Not production |
| 3 | Real Supabase + two devices | Requires credentials/devices |
| 4 | Production deployment + real users | Requires release approval |

### Commands

```bash
npm run test:capture
node scripts/test-webrtc.mjs
node scripts/test-webrtc-origin.mjs
node scripts/test-room-admission.mjs
node scripts/test-room-request-security.mjs
npx --no-install tsc --noEmit --incremental false
npm run lint
npm run build
git diff --check
```

Run the relevant subset after risky changes. Run all of them before M4 ships.

### Manual journey (M2+)

- Phone A creates a room; phone B joins with the code.
- Both pick booth/size/frame; choices match.
- Both get ready; camera permission; partner preview.
- Six moments capture; retry one missing side.
- Pick 4; refresh; selection persists.
- Filter + sticker + caption; partner sees it.
- Host locks; guest is read-only.
- Both download; open the PNG on the device.
- Expired room and third browser are denied.

Record browser/OS/device/network and any limitation. Do not use real participant photos for destructive tests.

---

## 4. Database and deployment discipline

- Treat applied migrations as immutable. The linked list for `faiwhrqwpakfrnrdpmvi` matched `001`–`012` locally and remotely on 2026-12-09; see the [exact output](PROGRESS.md#m3-acceptance).
- `010` was recorded before its `CASE` parenthesization fix. `011_repair_composition_validators.sql` reapplied both current validator bodies (v2 setup fields and the extended filter list). `012_finalize_capture_composition.sql` added the host lock RPC; it was applied with explicit approval after the pre-lock browser pass.
- `013_room_setup.sql` is already in use. The 2026-12-10 object check found its columns and functions, but migration history ended at `012`. Avoid replaying `013` or reusing its number. Reconcile history separately with approval before the next migration push.
- Compare live function bodies by MD5 of whitespace-stripped `prosrc`; a recorded version number alone does not prove the file and the database agree.
- Service-role keys stay server-side. Never expose them to the browser.
- Do not delete `storage.objects` directly; use the Storage API.
- Deployment, SQL execution, environment changes and production access need separate approval.

---

## 5. Commit discipline

- Commit at the end of a milestone or a clearly useful checkpoint.
- Keep source and docs in separate commits when the diff is large.
- Never commit `.env*`, `node_modules`, `.next`, build output, `supabase/.temp/**`, or generated caches.
- Use `git add <explicit paths>`, never `git add .` or `git add -A`.
- Commit message: `<type>(<scope>): <subject>` — imperative, ≤72 chars.
- After a source commit, update [PROGRESS.md](PROGRESS.md) with the hash, date and command results.

---

## 6. Handoff format

At the end of a milestone, report:

```text
Milestone:            M1 / M2 / M3 / M4
Shipped:              what a human can now do
Changed files:        grouped by area
Backend/migrations:   none, or names + applied/not applied
Commands run:         exact commands + results
Manual observations:  device/browser + what was seen
Unverified:           what still needs a real device/DB
Blocked:              anything stopping the next milestone
Next task:            the first concrete task of the next milestone
```

No completion percentage. No "done" without evidence. If a test was not run, say so.

---

## 7. Stop and ask if

- A change would alter room authority, host lock, capability auth, retention or private storage.
- A new dependency, migration, environment variable or deployment step is needed.
- A screenshot requires a feature the backend cannot support (solo, group of 4, video, payments, print, games).
- You cannot keep the existing capture/gallery journey working.
- The working tree contains unfamiliar user changes.
