# The tester-unlock block unlocks nothing here and is pasted per game

Priority: low
Repo: hectorchanht/nightwatcher
Source: `.planning/audits/drift-2026-12-29.md` D8

## Evidence

index.html:819-887. Its effect is relabelling `[data-pack-buy]` elements (index.html:843), and the page has none; nothing listens for `dawn-tester-change` or calls `dawnTesterUnlocked`. It still runs a body-wide MutationObserver (index.html:878) and an 800 ms timer (index.html:879) for the whole session. The same marked block is in goldenseam and beastbrawl. No shared version was found at dawnstudio.app/lib under the names dawn-redeem, dawn-tester-unlock or dawn-tester.

## Why it matters

A player who enters a valid code is told paid surfaces changed, but the game has none. Every fix to the block has to be repeated per game.

## Suggested fix

Decide whether this game needs the code at all. If yes, publish the block once in dawn-studio `lib/` and load it by URL like the other shared libs.
