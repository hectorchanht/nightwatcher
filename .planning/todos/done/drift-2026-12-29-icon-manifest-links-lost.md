# The page links no icon and no manifest: both were dropped by an analytics commit

Priority: high
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D1

## Evidence

Commit 4dcf317 (2026-11-30, "PostHog analytics wiring") removed six head tags that baseline 29c8686 had: three favicon links, apple-touch-icon, the manifest link and theme-color. It put `<link rel="icon" href="data:,">` there; v2 (695986f) dropped that too. index.html:3-31 has none of them today, and the live page has none (checked 2026-12-29). The files still ship (_routes.json:9-21), and tests/indexing.test.js:23-25 checks the name inside a manifest that no page loads.

## Why it matters

The browser never reads the manifest, so the declared app name, icons and standalone display do not apply. Browsers can still find /favicon.ico by convention, which hides the loss. The commit message did not mention the removal and no test noticed.

## Suggested fix

Restore the six tags from `git show 29c8686:index.html` (lines 7-12), after checking theme-color against the v2 background. Add a check to tests/indexing.test.js that index.html links the manifest, favicon and apple-touch-icon and that each target exists.

## Done 2027-01-01

The head links the favicons, apple-touch-icon and manifest again; `tests/indexing.test.js` checks each link and its file.
