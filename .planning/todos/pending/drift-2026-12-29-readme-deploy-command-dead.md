# README's release command points to tools that are not on this Mac

Priority: medium
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D3

## Evidence

README.en.md:9-11 and README.md:9-11 give `~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py`. Neither path exists on this Mac (checked 2026-12-29; other machines not checked). The changes since v2 are ordinary source commits with tests, not exported dist pushes.

## Why it matters

The documented way to ship cannot be followed here. If the script does exist elsewhere, pushing an exported dist could overwrite source changes made in this repo.

## Suggested fix

Confirm no other machine still uses the script, then replace the step with the current flow: branch, checks, preview URL, merge to main.
