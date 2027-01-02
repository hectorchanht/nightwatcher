# Night Watcher

**[繁體中文](README.md) | [English](README.en.md)**

**JadeFall series（玉降系列）** — Night Watcher 是 JadeFall 系列其中一作（先系列名，後遊戲名：`JadeFall 系列 — 守夜 Night Watcher`）。共用 canon、核心怪物／元素、art bible 及 pixel-fx 均存放於系列層面，不在此 repo。

https://nightwatcher.dawnstudio.app/ 的線上網站檔案 — 此 repo 即 deploy 來源。

**Pipeline（自 2026-11-30 起，G1）：** Cloudflare Pages 以 git 連接此 repo；每次 push 至 `main` 均自動 deploy，其他 branch 則各自獲得預覽網址 `https://<branch>.nightwatcher-26x.pages.dev`（merge 至 `main` 之前，以此作 dev 階段）。發佈新 build 的步驟：匯出 artifact，將檔案寫入本機 dist mirror，然後以下列指令 push

    ~/workspace/venvs/deploy/bin/python ~/workspace/game-sites/gh-push-dist.py nightwatcher <dist-dir> "<message>"

切勿對此 project 使用 direct-upload（git-connected project 會拒絕 pages-deploy-dir.py）。
Baseline commit = 2026-11-30 線上網站的 byte-identical 快照。

## v2 結構（2026-12-05）

- `index.html` — 頁面：HUD、棋盤、tray、saga map、選單（語言、analytics opt-out、兌換碼）。
- `engine.js` — 規則、平衡及 stage generator（不涉 DOM）。Stage 即資料：Dawn Map Lib 路線 template × Dawn Glyph 角色名冊 × 難度參數，設計容量為 500 個 stage；第 1 章（20 個 stage）已可遊玩。
- 共用 lib，以 URL 載入，絕不複製：`https://dawnstudio.app/lib/dawn-glyph/v1/dawn-glyph.js`（怪物／塔／地形／UI glyph）及 `https://dawnstudio.app/lib/dawn-map/v1/dawn-map.js`（地形含義及其套用、地面 tile、wave 詳情的 glyph + 數字 pill、saga 地圖的關卡縮圖、路線 template；本遊戲只保留自己的數字 `TERRAIN_TUNING`）。來源：`hectorchanht/dawn-studio` → `lib/`。

## GAME FOCUS LOCK + 難度（2026-12-07）

- 鎖定：共用的 Dawn Focus Lock（`https://dawnstudio.app/lib/dawn-focus-lock/v1/dawn-focus-lock.js`，來源 `hectorchanht/dawn-studio` → `lib/dawn-focus-lock/`）在棋盤右上角掛載 44px 的鎖頭 toggle。Wave 開始時自動鎖定；stage 結束時解除；隨時一 tap 即可切換。缺少 lib 時會顯示 lib-error sheet，絕不靜默地以殘缺遊戲運行。
- 回合進行期間，棋盤上不會出現任何覆蓋物：沒有 wave banner（改由 HUD 的 wave pill 閃動），沒有 undo toast（改由玉 pill 閃動）；stage banner 只在回合前顯示，並於首個 wave 開始時清除。
- 難度：安眠／守夜（出廠平衡）／地獄，可在 saga map 或選單選擇，按裝置儲存。數值位於 `engine.js` 的 `MODES`（怪物 HP、怪物速度、營火 HP、起始玉）。遊戲途中更改，會待下一個 stage 才生效。

## 遊戲 icon law（2026-12-25，conv-1771）

- 戰鬥畫面、塔卡及選單只顯示 icon + 數字；文字存放於 `aria-label`／`title` 及詳情檢視：**塔卡旁的資訊按鈕**（或在卡上長按／右 click）= 名稱、數值、建造方法；tap 下一 wave 的 chip = 怪物及地形名稱；tap 難度（一／二／三團火焰）= 其名稱。
- 選單上唯一保留的文字是 analytics 同意聲明（`data-design-lint="skip"`）：同意開關必須說明所分享的內容。
- 玉一律使用共用的 `jade` 環（頁面內的 `jade(n)`），絕不使用菱形。Canvas 只繪畫數字及 glyph，絕不繪畫文字。
- 棋盤延伸至螢幕邊緣（佔 320×640 手機 >= 70 %）。塔 sheet 覆於棋盤下緣之上，絕不改變棋盤大小。任何 sheet 開啟時，回合均會暫停。
- 欠缺的標誌須先加入共用的 Dawn Glyph lib，然後提升頁面中 lib URL 的 `?v=`（CDN 會讓手機保留舊 lib 達 4 h）。

## 首課與存檔（2027-01-01）

- 首課用共用的 Dawn Teach：新玩家先起塔，再開第一波；升級待首次夠玉才教。提示條只在兩波之間出現，印明場上 0 隻怪；塔未起好（或未跳過教學）之前，第一波不會開始。每步只教一次，有舊紀錄的玩家不教。規格：dawn-ai `canon/Fleet-Mode-Specs.md`。測試：`node tests/qc.js --lesson`。
- 進度由共用的 Dawn Save 保存（key `nightwatcher.save`，附備份）。舊 key `nightwatcher-saga-v1` 只讀入一次，原檔不改。測試：`node tests/progress.test.js`。
- 敗陣結算列出衝破防線的怪物及數目。

## 檢查

- `node tests/indexing.test.js` — canonical／robots／sitemap，以及 JadeFall 系列名先行（title、og／twitter title、manifest、兩份 README），於 CI 執行。
- `node tests/affordance.test.js` — 按鈕只有一個來源（`index.html` 內的 `.btn` + variant；新外觀須為 `.btn.<name>` variant，絕不自立 class），而每個長按動作均有可見按鈕（conv-676/677），於 CI 執行。
- `node tests/popup.test.js` — 在 popup 以外按下即會關閉 popup（conv-679），於 CI 執行。新 overlay 須加入 `index.html` 的 `CLOSE_BTN`（附自身的關閉按鈕），或帶有 `data-must-answer="<reason>"`。`node tests/qc.js --pop` 會在真實的 320px 頁面上按壓測試。
- **主題（canon conv-742）：** 首次開啟為 dark，設定內可切換 cream light theme，選擇存於 `dawn-theme`（共用 [@dawn-studio/theme](https://dawnstudio.app/lib/dawn-theme/v1/dawn-theme.js)）。場景、HUD 及操作鍵在兩個 theme 皆為 dark。測試：`node tests/theme.test.js`。
- `node tests/gold.test.js` — 金色只表示價值（星、等級、獎賞）與時間（破曉線、當前之夜）；復原掣與價錢不用金。規則見 `.planning/rulings.md`，CI 會跑。
- `node tests/icon-law.test.js` — icon law 的靜態部分，於 CI 執行。渲染部分位於 `tests/qc.js`。

- `node tests/check.js` — 共用 lib 可連達，identity 及地形調校一致，stage 1–500 有效（路線、塔基、平滑難度、每個 stage 只加入一樣新事物），greedy bot 可通過每個可遊玩的 stage，而甚麼都不做則每個 stage 皆敗。於 CI 執行。
- `node tests/check.js` 同時固定難度級別：地獄會改變 HP／速度／營火／玉，保留角色名冊，而 greedy bot 在此級別的表現確實較差。
- `node tests/qc.js [url] [--shots dir]`（`DAWN_LIB_DIR=<dawn-studio>/lib` 由本機 checkout 提供共用 lib）— 鎖定 toggle 存在且 ≥44px，tap 時 icon 切換，鎖定後頁面絕不移動，wave 開始即鎖定，回合進行期間棋盤上沒有 banner／toast，地獄會改變實際數值；另外以 headless Chrome 在 360×740 及 390×844 觸控環境檢查：棋盤佔 viewport ≥ 55 %，戰鬥畫面沒有兌換表格，棋盤上沒有文字標籤，3 座塔 + 一個 wave 不會開啟升級 sheet，明確 tap 塔時 sheet 於棋盤中心以下開啟，wave 1 載入後即可遊玩，以及 saga map 和 `?stage=` gate。
