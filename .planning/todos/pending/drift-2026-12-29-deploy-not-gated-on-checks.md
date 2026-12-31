# Failing tests do not stop a deploy

Priority: medium
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D4

## Evidence

README.en.md:9: every push to main auto-deploys. .github/workflows/check.yml:4-6 runs on the same push, so it reports beside the deploy, not before it. The GitHub API shows main as unprotected with required status checks off (read 2026-12-29).

## Why it matters

A commit that breaks the game reaches players even when CI is red.

## Suggested fix

Require the `check` job on main through branch protection, or let CI do the deploy after the tests. This changes how everyone pushes to main, so decide it first.
