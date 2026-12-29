# The button test cannot see buttons created without a class

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D7

## Evidence

tests/affordance.test.js:17 only matches `createElement("button")` lines that also set className. index.html:852 and :859 create the two redeem buttons with no class, styled by `.dawn-redeem button` at index.html:824. The test still prints "every button wears .btn".

## Why it matters

The one-button-source rule (README.en.md:39) is already broken in the menu, and the test reports it as met.

## Suggested fix

Make a script-created button without a class fail, then move the redeem buttons to `.btn` variants.
