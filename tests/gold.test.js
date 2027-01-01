// Gold keeps one meaning (Supercell quality gate S4, .planning/rulings.md): worth (stars, levels, the reward) and time (the dawn line, the
// night you are on). Run: node tests/gold.test.js [--file other.html]. No network, no browser.
// Fails (exit 1) when a line of index.html paints gold and is not on the list below, when undo or a price does, or when the list names a use that is gone.
const fs = require('node:fs'), path = require('node:path')

// what may be gold: [a piece of the line that paints it, which meaning it carries]
const GOLD = [
  ['--danger:#ff6b57; --fire:#ff8a3d;', 'token'], ['--prize:#2b2413;', 'token: the reward tile'], ['--danger:#a8321f;', 'token, light theme'],
  ['.towerinfo>svg{', 'token on the tower art tile'], ['var TOKEN={', 'token map'],
  ['--well:#fdfaf2;', 'token: the reward tile, light theme'],
  ['@keyframes statBump', 'worth: jade or the campfire changed'],
  ['.dawnline i{', 'time: the night runs toward dawn'], ['.node.cur{', 'time: the night you are on'], ['svg("stage",44,', 'time: night N begins'],
  ['.ts-head .lv{', 'worth: tower level'], ['id="upBtn"', 'worth: the star an upgrade adds'], ['{var tw=V.sheet;if(tw&&G.upgrade(tw))', 'worth: a level gained'], ['DG.draw(ctx,"star"', 'worth: tower level on the board'],
  ['.ritem.total{', 'worth: the reward'], ['waveClear:function(bonus)', 'worth: the wave bonus'], ['$("ovStars").innerHTML', 'worth: stars won'], ['class="nst"', 'worth: stars on the saga map'], ['id="sagaTitle"', 'worth: star total'],
  ['var EL={metal:', 'element metal: the arrow tower only'], ['if(type==="arrow"){burst', 'element metal: its hit'], ['if(pr.type==="arrow")', 'element metal: its arrow'],
  ['if(pr.type==="flame")', 'fire art: the hot core of a flame'], ['V.emberT-=dt', 'fire art: campfire embers'],
]
function judge(html) {
  const lines = html.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /#ffd34d|var\(--gold\)|--gold:|--prize/i.test(l)), e = []
  for (const [n, l] of lines) if (!GOLD.some(([mark]) => l.includes(mark))) e.push(`line ${n} paints gold and is not on the list: ${l.trim().slice(0, 110)}`)
  for (const [mark, why] of GOLD) if (!lines.some(([, l]) => l.includes(mark))) e.push(`the list names a gold use that is gone: ${mark} (${why})`)
  for (const [, l] of lines) if (/btn undo|\.cost\{|class="pix cost"[^>]*ffd34d/.test(l) && !l.includes('id="upBtn"')) e.push(`undo or a price wears gold: ${l.trim().slice(0, 110)}`)
  return e
}
const i = process.argv.indexOf('--file'), file = i > 0 ? process.argv[i + 1] : path.join(__dirname, '..', 'index.html'), html = fs.readFileSync(file, 'utf8')
const errors = judge(html)
// the gate can go red: a gold price must fail
if (i < 0 && !judge(html.replace('.cost{', '.cost{background:var(--gold);')).length) errors.push('self-check: a gold price passed')
errors.forEach(x => console.log('FAIL ' + x)); console.log(errors.length ? `${errors.length} FAILED` : 'gold: worth and time only'); process.exit(errors.length ? 1 : 0)
