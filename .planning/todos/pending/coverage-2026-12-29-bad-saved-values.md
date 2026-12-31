# Bad saved values: stage NaN, or a page that does not start

Priority: low
Repo: hectorchanht/nightwatcher
Source: `../../audits/coverage-2026-12-29.md`, B1 and B2. Severity: low.

- index.html:366: `loadSave` should also require a whole-number `unlocked` of 1 or more, else start a new save.
- engine.js:67: `modeOf` should use `MODE_ORDER.indexOf(id) >= 0`.
- Add both cases to `tests/progress.test.js`: `{"v":1,"stars":{}}` and difficulty `"constructor"`.
