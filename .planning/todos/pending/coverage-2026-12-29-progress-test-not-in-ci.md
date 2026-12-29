# tests/progress.test.js does not run in CI

Priority: low
Repo: hectorchanht/nightwatcher
Source: `../../audits/coverage-2026-12-29.md`. The coverage task allowed test files only, so the workflow was left alone.

- .github/workflows/check.yml: add `- run: node tests/progress.test.js` (no browser, no network).
- README.md and README.en.md, Checks section: add one line for it.
