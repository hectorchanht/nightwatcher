# Duplicate code: 1 clone, 6 lines, in the test setup

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D10

## Evidence

dup-sweep: `{"clones":1,"duplicatedLines":6,"lines":972}`; tests/icon-law.test.js:7 and tests/popup.test.js:7 share the check counter and page loading. The same setup, slightly varied, is in affordance, indexing and loader tests. There is no earlier drift audit; the board's recorded count is also 1, so no growth. 972 lines means the sweep did not count index.html (1,277 lines).

## Why it matters

Small today, but each new static test copies it again. Copies inside index.html, such as D8, are invisible to this metric.

## Suggested fix

Extract one `tests/lib` helper (check counter, page loader, finish) and use it in the five static tests. No shared home is registered for this repo in dup-sweep's homes.json; add it there.
