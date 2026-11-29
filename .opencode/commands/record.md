---
description: Record an accepted slice in the progress ledger and matrix
agent: scribe
---

Record the accepted slice in the progress ledger.

Target commit: $ARGUMENTS

If the target above is empty, record HEAD. That is the normal case: run this right after the code commit lands.

HEAD summary:
!`git log -1 --oneline`

Files in HEAD:
!`git show --stat --oneline HEAD`

Follow your procedure exactly. Edit only files under docs/project-roadmap/. Then print the exact git commands I should run.
