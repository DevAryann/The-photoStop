# Photobooth

A collaborative web photobooth: two people join a room, capture six synchronized moments, pick four photos, style the strip, and download a shared keepsake. No account required.

The product is being rebuilt to match a light, pink, five-step photobooth wizard while keeping the existing capture, WebRTC, gallery and Supabase backend.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS v4 + CSS Modules
- Supabase Postgres, Storage and Realtime
- WebRTC for the paired camera view
- Native Canvas for the final PNG (no image library)

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in Supabase + TURN values
npm run dev
```

Open http://localhost:3000.

## Checks

```bash
npm run test:capture
node scripts/test-webrtc.mjs
node scripts/test-webrtc-origin.mjs
node scripts/test-room-admission.mjs
node scripts/test-room-request-security.mjs
npx --no-install tsc --noEmit --incremental false
npm run lint
npm run build
```

## Documentation

Start at [`docs/README.md`](docs/README.md).

- [`docs/DESIGN.md`](docs/DESIGN.md) — visual system.
- [`docs/UI_CLONE_SPEC.md`](docs/UI_CLONE_SPEC.md) — screen-by-screen build spec.
- [`docs/project-roadmap/MASTER_ROADMAP.md`](docs/project-roadmap/MASTER_ROADMAP.md) — four milestones and the [working timeline](docs/project-roadmap/MASTER_ROADMAP.md#5-working-timeline).
- [`docs/project-roadmap/PROGRESS.md`](docs/project-roadmap/PROGRESS.md) — current state and next task.

## Current status

M3 was accepted on 2026-12-09 on local branch `m3-style-lock-done`. Two desktop Chrome profiles completed capture, styled the shared strip, and opened matching PNGs after the host locked it. The remaining work is real-device verification and release preparation. See the [progress ledger](docs/project-roadmap/PROGRESS.md) for evidence, migration status and open checks.
