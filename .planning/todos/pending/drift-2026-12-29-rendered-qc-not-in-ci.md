# The rendered QC runs only by hand

Priority: medium
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D6

## Evidence

tests/qc.js is the only check that opens the real page (board size, lock, popups, tower sheet, icon law on canvas). .github/workflows/check.yml:14-19 runs the six other test files and not this one. README.en.md:41 says the rendered half is in qc.js, but no document says when to run it.

## Why it matters

A layout or input regression passes CI. qc.js passes today, so this is a gap in the gate, not a current bug.

## Suggested fix

Run it in CI with the runner's Chrome (`CHROME` env is already supported). Split it with the existing `--law`, `--pop` and `--play` flags as parallel jobs.
