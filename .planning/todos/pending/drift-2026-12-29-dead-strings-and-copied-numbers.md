# Small dead strings and copied balance numbers

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D11

## Evidence

The i18n keys `lang` and `towers` are defined in all four languages (index.html, the `I` table) and never read. tests/check.js:44 hardcodes the highland bonus 0.6, which is `TERRAIN_TUNING.highland.rangeAdd` at engine.js:37.

## Why it matters

If the highland bonus is retuned, the bot keeps placing towers by the old number and the balance gate measures the wrong thing.

## Suggested fix

Delete the two keys; read `E.TERRAIN_TUNING.highland.rangeAdd` in the bot.
