# README says a missing shared lib always shows the error sheet; since 897d3d6 the game plays on

Priority: medium
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D2

## Evidence

README.en.md:24 and README.md:24: "Missing lib = the lib-error sheet, never a silent half-game". Commit 897d3d6 (2026-12-23) changed this: index.html:308 installs a local focus-lock fallback, and index.html:314 shows the sheet only when DawnMap or NWEngine is missing. tests/loader.test.js pins the new behaviour.

## Why it matters

The README and a CI test state opposite rules. Someone following the README would remove the fallback.

## Suggested fix

Rewrite the line in both READMEs: one automatic reload, then glyph and focus-lock degrade to local fallbacks; only map and engine show the sheet.
