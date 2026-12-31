# README's Checks section leaves out a CI test and two QC modes

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D9

## Evidence

tests/loader.test.js runs in CI (.github/workflows/check.yml:15) but is missing from README.en.md:36-47 and README.md:36-47. The `--law` and `--play` flags (tests/qc.js:3) are undocumented; only `--pop` is mentioned.

## Why it matters

The loader rule is the one the README also states wrongly (D2), so its test is the one a reader most needs to find.

## Suggested fix

Add one line for loader.test.js and list the three qc.js modes, in both READMEs.
