# Night Watcher

**JadeFall series (玉降系列)** — Night Watcher is one entry in the JadeFall series (series name first, game name after: `JadeFall 系列 — 守夜 Night Watcher`). Shared canon, core monsters/elements, art bible and pixel-fx live at series level, not in this repo.

Live site files for https://nightwatcher.dawnstudio.app/ — this repo is the deploy source.

**Pipeline (since 2026-11-30, G1):** Cloudflare Pages is git-connected to this repo; every push to `main` auto-deploys, and every other branch gets a preview at `https://<branch>.nightwatcher.pages.dev` (use it as the dev stage before merging to `main`). To ship a new build: export the artifact, write the files into the local dist mirror, then push with

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py nightwatcher <dist-dir> "<message>"

Do NOT direct-upload this project (pages-deploy-dir.py is rejected on git-connected projects).
Baseline commit = byte-identical snapshot of the live site on 2026-11-30.

## v2 layout (2026-12-05)

- `index.html` — page: HUD, board, tray, saga map, menu (language, analytics opt-out, redeem code).
- `engine.js` — rules, balance and the stage generator (no DOM). Stages are data: Dawn Map Lib route templates × the Dawn Glyph roster × difficulty parameters, designed for 500 stages; chapter 1 (20 stages) is playable.
- Shared libs, loaded by URL and never copied: `https://dawnstudio.app/lib/dawn-glyph/v1/dawn-glyph.js` (monster / tower / terrain / UI glyphs) and `https://dawnstudio.app/lib/dawn-map/v1/dawn-map.js` (terrain meanings + route templates). Source: `hectorchanht/dawn-studio` → `lib/`.

## Checks

- `node tests/check.js` — shared libs reachable, identity and terrain tuning consistent, stages 1–500 valid (routes, tower ground, smooth difficulty, one new thing per stage), a greedy bot wins every playable stage and doing nothing loses each one. Runs in CI.
- `node tests/qc.js [url] [--shots dir]` — headless Chrome on 360×740 and 390×844 with touch: board ≥ 55 % of the viewport, no redeem form on the battle face, no text labels on the board, 3 towers + a wave opens no upgrade sheet, an explicit tower tap opens it below the board centre, wave 1 playable from load, saga map and `?stage=` gate.
