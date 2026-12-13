# Photobooth

A collaborative web photobooth: two people join a room, capture six synchronized moments, pick four photos, style the strip, and download a shared keepsake. No account required.

The five-step wizard shares room choices and strip edits. Camera backgrounds and preview filters stay on each participant's device.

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
git diff --check
```

## Documentation

Start at [`docs/README.md`](docs/README.md).

- [`docs/DESIGN.md`](docs/DESIGN.md) — visual system.
- [`docs/UI_CLONE_SPEC.md`](docs/UI_CLONE_SPEC.md) — screen-by-screen build spec.
- [`docs/project-roadmap/MASTER_ROADMAP.md`](docs/project-roadmap/MASTER_ROADMAP.md) — four milestones and the [working timeline](docs/project-roadmap/MASTER_ROADMAP.md#5-working-timeline).
- [`docs/project-roadmap/PROGRESS.md`](docs/project-roadmap/PROGRESS.md) — current state and next task.

## Current status

M4 desktop verification passed on 2026-12-13. Two isolated Chromium profiles used fake cameras and the local production build to capture six moments, resolve conflicting picks, lock the strip and download identical PNGs. See [verification evidence](docs/project-roadmap/PROGRESS.md#m4-verification) and the [remaining launch gates](docs/project-roadmap/MVP_SCOPE.md#6-the-only-launch-gates), including the physical phone checks.
