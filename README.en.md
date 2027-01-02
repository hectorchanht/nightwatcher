# Night Watcher

**[繁體中文](README.md) | [English](README.en.md)**

**JadeFall series (玉降系列)** — Night Watcher is one entry in the JadeFall series (series name first, game name after: `JadeFall 系列 — 守夜 Night Watcher`). Shared canon, core monsters/elements, art bible and pixel-fx live at series level, not in this repo.

Live site files for https://nightwatcher.dawnstudio.app/ — this repo is the deploy source.

**Pipeline (since 2026-11-30, G1):** Cloudflare Pages is git-connected to this repo; every push to `main` auto-deploys, and every other branch gets a preview at `https://<branch>.nightwatcher-26x.pages.dev` (use it as the dev stage before merging to `main`). To ship a new build: export the artifact, write the files into the local dist mirror, then push with

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py nightwatcher <dist-dir> "<message>"

Do NOT direct-upload this project (pages-deploy-dir.py is rejected on git-connected projects).
Baseline commit = byte-identical snapshot of the live site on 2026-11-30.

## v2 layout (2026-12-05)

- `index.html` — page: HUD, board, tray, saga map, menu (language, analytics opt-out, redeem code).
- `engine.js` — rules, balance and the stage generator (no DOM). Stages are data: Dawn Map Lib route templates × the Dawn Glyph roster × difficulty parameters, designed for 500 stages; chapter 1 (20 stages) is playable.
- Shared libs, loaded by URL and never copied: `https://dawnstudio.app/lib/dawn-glyph/v1/dawn-glyph.js` (monster / tower / terrain / UI glyphs) and `https://dawnstudio.app/lib/dawn-map/v1/dawn-map.js` (terrain meanings and how they are applied, ground tiles, the glyph + number pills of the wave sheet, the level previews of the saga map, route templates; this game keeps only its numbers, `TERRAIN_TUNING`). Source: `hectorchanht/dawn-studio` → `lib/`.

## GAME FOCUS LOCK + difficulty (2026-12-07)

- Lock: the shared Dawn Focus Lock (`https://dawnstudio.app/lib/dawn-focus-lock/v1/dawn-focus-lock.js`, source `hectorchanht/dawn-studio` → `lib/dawn-focus-lock/`) mounts a 44px padlock toggle in the board's top-right corner. A wave start auto-locks; the stage end releases it; one tap toggles it any time. Missing lib = the lib-error sheet, never a silent half-game.
- Mid-round, nothing appears over the board: no wave banner (the HUD wave pill pulses instead), no undo toast (the jade pill pulses); the stage banner is pre-round only and clears on the first wave.
- Difficulty: 安眠 / 守夜 (shipped balance) / 地獄, picked on the saga map or in the menu, saved per device. Numbers live in `engine.js` `MODES` (monster HP, monster speed, campfire HP, opening jade). Mid-run changes wait for the next stage.

## Game icon law (2026-12-25, conv-1771)

- Battle face, tower cards and menu show icon + number only; the words live in `aria-label` / `title` and in detail views: **the info button beside the tower cards** (or a long press / right click on a card) = name, numbers, how to build; tap the next-wave chip = monster and terrain names; tap a difficulty (one / two / three flames) = its name.
- The one text kept on the menu is the analytics consent line (`data-design-lint="skip"`): a consent switch must say what is shared.
- Jade is always the shared `jade` ring (`jade(n)` in the page), never a diamond. The canvas draws numbers and glyphs, never words.
- The board bleeds to the screen edges (>= 70 % of a 320×640 phone). The tower sheet lies over the board's bottom edge and never resizes it. Any open sheet holds the round.
- A missing sign goes into the shared Dawn Glyph lib first, then the page's `?v=` on the lib URL is bumped (the CDN lets phones keep the old lib for 4 h).

## First lesson and save (2027-01-01)

- The first lesson uses the shared Dawn Teach: a new player builds a tower, then calls the first wave; the upgrade is taught the first time there is jade for one. The bar shows only between waves and prints 0 beasts: the first wave does not start before a tower stands (or the lesson is skipped). Each step is taught once; a player with a record is not taught. Spec: dawn-ai `canon/Fleet-Mode-Specs.md`. Test: `node tests/qc.js --lesson`.
- Progress is kept by the shared Dawn Save (key `nightwatcher.save`, with a backup). The old key `nightwatcher-saga-v1` is read once and never changed. Test: `node tests/progress.test.js`.
- A lost night lists the beasts that broke through, with their number.

## Checks

- `node tests/indexing.test.js` — canonical / robots / sitemap, plus the JadeFall series name first (title, og/twitter title, manifest, both READMEs), in CI.
- `node tests/affordance.test.js` — one button source (`.btn` + variants in `index.html`; a new look is a `.btn.<name>` variant, never its own class) and a visible button for every long-press action (conv-676/677), in CI.
- `node tests/popup.test.js` — popups close on a press outside them (conv-679), in CI. A new overlay goes into `CLOSE_BTN` in `index.html` (its own close button), or carries `data-must-answer="<reason>"`. `node tests/qc.js --pop` presses them on a real 320px page.
- **Themes (canon conv-742):** dark opens first; the settings switch to a cream light theme, kept in `dawn-theme` through the shared [@dawn-studio/theme](https://dawnstudio.app/lib/dawn-theme/v1/dawn-theme.js). The scene, the HUD and the play controls are dark in both. Test: `node tests/theme.test.js`.
- `node tests/gold.test.js` — gold means worth (stars, levels, rewards) and time (the dawn line, the current night) only; undo and prices never wear it. Rule in `.planning/rulings.md`, runs in CI.
- `node tests/icon-law.test.js` — static half of the icon law, in CI. The rendered half is in `tests/qc.js`.

- `node tests/check.js` — shared libs reachable, identity and terrain tuning consistent, stages 1–500 valid (routes, tower ground, smooth difficulty, one new thing per stage), a greedy bot wins every playable stage and doing nothing loses each one. Runs in CI.
- `node tests/check.js` also pins the difficulty tiers: 地獄 changes HP / speed / campfire / jade, keeps the roster, and the greedy bot really does worse on it.
- `node tests/qc.js [url] [--shots dir]` (`DAWN_LIB_DIR=<dawn-studio>/lib` serves the shared libs from a local checkout) — lock toggle present, ≥44px, icon swaps on tap, locked page never moves, a wave start locks, no banner/toast over the board mid-round, 地獄 changes the live numbers; plus, headless Chrome on 360×740 and 390×844 with touch: board ≥ 55 % of the viewport, no redeem form on the battle face, no text labels on the board, 3 towers + a wave opens no upgrade sheet, an explicit tower tap opens it below the board centre, wave 1 playable from load, saga map and `?stage=` gate.
