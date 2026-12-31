# Analytics still reports the 2026-12-07 build

Priority: medium
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D5

## Evidence

index.html:1273 sends `version:'nightwatcher-v2.1-20261207'`, set in 465f010. Five later commits changed index.html: fcfbeeb, 897d3d6, b1a323a, 80eac0b, 2273d6d.

## Why it matters

Errors and play data from the loader, icon-law and popup releases cannot be told apart from the 2026-12-07 build.

## Suggested fix

Bump the version now, and add a check or a build-time value so it cannot stay behind again.
