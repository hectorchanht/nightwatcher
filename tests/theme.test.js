// Theme gate (conv-742, T43): dark opens first, a saved light choice opens on cream, text is 4.5:1 or better in both. Run: node tests/theme.test.js
// Fails (exit 1) when a page loses a theme, its head script or its switch, or a token pair drops under WCAG 2.2 1.4.3. No network, no browser.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')

// page: [light selector, light panel token, ink tokens that sit on it, other [ink, background] pairs]
const PAGES = { 'index.html': [':root[data-theme="light"] :is(.sheet,.saga-inner)', '--panel', ['--ink', '--ink2', '--jade', '--bronze', '--danger', '--fire', '--water', '--gold', '--wood', '--earth'],
  [['--ink', '--panel2'], ['--ink2', '--panel2'], ['--ink', '--well'], ['--prize-ink', '--prize'], ['--ink', '--node']]] }
const lum = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
const tokens = (html, sel) => { const css = html.replace(/\/\*[\s\S]*?\*\//g, ''), i = css.indexOf(sel + '{'); return i < 0 ? {} : Object.fromEntries([...css.slice(i, css.indexOf('}', i)).matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{6})\b/gi)].map(m => [m[1], m[2]])) }
// the head script, run against a fake page: what theme opens with this saved choice?
const opens = (html, saved) => {
  const js = html.match(/<script>(try\{var t=localStorage[\s\S]*?)<\/script>/), at = {}
  if (!js || js.index > html.indexOf('<style')) return 'no head script before the styles'
  vm.runInNewContext(js[1], { localStorage: { getItem: () => saved }, document: { documentElement: { setAttribute: (k, v) => { at[k] = v }, style: {} }, querySelector: () => null } })
  return at['data-theme']
}

function check(files) {
  const e = []
  for (const [page, [sel, panel, inks, more]] of Object.entries(PAGES)) {
    const html = files[page], base = tokens(html, ':root')
    for (const [saved, want] of [[null, 'dark'], ['light', 'light'], ['nonsense', 'dark']]) if (opens(html, saved) !== want) e.push(`${page}: saved ${saved} opens ${opens(html, saved)}, not ${want}`)
    if (!Object.keys(tokens(html, sel)).length) e.push(`${page}: no light tokens at ${sel}`)
    for (const [name, t] of [['dark', base], ['light', { ...base, ...tokens(html, sel) }]]) {
      for (const [ink, bg] of [...inks.map(i => [i, panel]), ...(name === 'light' ? more : [])]) if (!t[ink] || !t[bg]) e.push(`${page}: ${name} has no ${ink} or ${bg}`); else if (ratio(t[ink], t[bg]) < 4.5) e.push(`${page}: ${name} ${ink} on ${bg} is ${ratio(t[ink], t[bg]).toFixed(2)}:1`)
      if (t[panel] && (name === 'light' ? lum(t[panel]) < .8 || /^#ffffff$/i.test(t[panel]) : lum(t[panel]) > .05)) e.push(`${page}: ${name} ${panel} is ${t[panel]}`)
    }
    if (!/<button[^>]*id="themeBtn"[^>]*role="switch"/.test(html) || !html.includes('dawn-theme/v1/dawn-theme.js') || !/btn\.addEventListener\("click"/.test(html)) e.push(`${page}: the switch is missing or not wired`)
  }
  return e
}

const files = Object.fromEntries(Object.keys(PAGES).map(n => [n, fs.readFileSync(path.join(__dirname, '..', n), 'utf8')])), errs = check(files)
if (!errs.length) for (const page of Object.keys(PAGES)) { // self-test: each break must be caught
  const [sel, panel, inks, more] = PAGES[page], ink = inks[0] || more[0][0], html = files[page], at = html.indexOf(sel + '{'), body = html.slice(at, html.indexOf('}', at)), swap = (name, hex) => html.replace(body, body.replace(new RegExp(`${name}:#[0-9a-f]{6}`), `${name}:${hex}`))
  for (const [what, broken] of [['no light theme', html.replace(sel + '{', '.gone{')], ['pale text on cream', swap(ink, '#b9c4b4')], ['a white panel', swap(panel, '#ffffff')], ['light first', html.replace(/(<script>try\{var t=.*?)t="dark"/, '$1t="light"')], ['no switch', html.replace('id="themeBtn"', 'id="gone"')]])
    if (broken === html) errs.push(`self-test: ${page}: "${what}" no longer applies`); else if (!check({ ...files, [page]: broken }).length) errs.push(`self-test: ${page}: "${what}" was not caught`)
}
if (errs.length) { console.error('theme FAILED:\n- ' + errs.join('\n- ')); process.exit(1) }
console.log('theme ok: dark first, saved light on cream, text at 4.5:1 or better in both, self-test bites')
