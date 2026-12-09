# Photobooth documentation

Start here for active documentation. Retired plans and reports live in [`archive/`](archive/).

## Start here

| Doc | What it answers |
| --- | --- |
| [DESIGN.md](DESIGN.md) | Colour, type, spacing, components, motion, responsive and accessibility rules |
| [UI_CLONE_SPEC.md](UI_CLONE_SPEC.md) | Every screen, copy, state, data and code map for the 11-screen wizard |
| [REFERENCE.md](REFERENCE.md) | Map of the local-only reference screenshots, flow order, and what not to copy |
| [project-roadmap/MASTER_ROADMAP.md](project-roadmap/MASTER_ROADMAP.md) | The four milestones and the [working timeline](project-roadmap/MASTER_ROADMAP.md#5-working-timeline) |
| [project-roadmap/MVP_SCOPE.md](project-roadmap/MVP_SCOPE.md) | Launch definition, in-scope list, cut list, gates |
| [project-roadmap/PROGRESS.md](project-roadmap/PROGRESS.md) | What is actually done, with evidence, and the next task |
| [project-roadmap/DEVELOPMENT_WORKFLOW.md](project-roadmap/DEVELOPMENT_WORKFLOW.md) | How to work in milestone mode, verify, and hand off |

## Reference (backend)

| Doc | What it answers |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Current synchronized capture and export, followed by the initial system design |
| [DATABASE.md](DATABASE.md) | Current migration state, followed by the initial room schema design |

Use the implementation and `supabase/migrations/` for current backend contracts and security policies. The numbered sections in these two files are design history.

## Archive

[`archive/`](archive/) contains the old product spec, product vision, reassessment, feature matrix, M1–M4 reconstruction notes and the shared-strip operations note. They are kept for history and backend context. Do not use them as the current plan.

## Current source of truth

1. For how it should look: `DESIGN.md`.
2. For what each screen contains: `UI_CLONE_SPEC.md`.
3. For what ships and in what order: `MASTER_ROADMAP.md` + `MVP_SCOPE.md`.
4. For what is actually true today: `PROGRESS.md`.
