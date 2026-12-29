# Merged branches are still on the remote

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D13

## Evidence

`git cherry main <branch>` shows nothing unmerged on origin/focus-lock-difficulty-2026-12-07, origin/icon-law, origin/jadefall-series-name, origin/v2, origin/worktree-jadefall-label-guard, or local icon-law.

## Why it matters

Each branch has a public preview URL per README.en.md:9, so old builds may stay reachable. The previews were not checked.

## Suggested fix

Delete them after confirming no live session uses them. worktree-jadefall-label-guard is still checked out in a worktree.
