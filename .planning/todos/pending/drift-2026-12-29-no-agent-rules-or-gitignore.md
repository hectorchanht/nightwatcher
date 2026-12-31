# No CLAUDE.md and no .gitignore

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D12

## Evidence

Neither file is tracked. Standing rules (icon law, one button source, popup handling, shared libs by URL) live only in the README. `git status` in the main checkout lists `.claude/` as untracked because agent worktrees are created there.

## Why it matters

An agent session does not load README rules automatically, and a broad `git add` could pick up a nested worktree.

## Suggested fix

Add a short CLAUDE.md that points to the README rules and the check commands, and a .gitignore with `.claude/worktrees/`. Run the dawn-publish check afterwards: this repo publishes by allowlist.
