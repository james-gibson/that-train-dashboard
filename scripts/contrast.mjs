#!/usr/bin/env node
/**
 * The ink audit (RULES-09): an ink that carries meaning is measured as it lands —
 * after any alpha, against its ground, and against the ink it touches.
 *
 * This seed has a component library, not a chart series: the pairs that matter
 * are the ones Pouf actually paints — body and secondary ink on the page and on
 * a cushion, the ink that sits ON a pastel accent, code ink on its inverse slab,
 * and the focus ring. They are declared here, one line each, because a script
 * cannot infer which greys are semantic.
 *
 * Two deliberate constraints, both from the rule:
 *
 *   - both themes are measured. Dark mode is not a separate opinion; the
 *     accents stay pastel and the ink on them has to clear the same floor.
 *   - a value that is not a plain hex after `var()` resolution is a refusal to
 *     measure, not a guessed number. Alpha and `color-mix()` are how a
 *     hand-measured token goes stale; `--focus` used to be an
 *     `rgba(…)` fallback and is now a declared token so it can be checked.
 *
 * There is no waiver list: a finding is fixed (in the token, or by widening the
 * ladder), never muted.
 *
 *   node scripts/contrast.mjs
 */
import { readFileSync } from 'node:fs'

const CSS = 'src/components/pouf/pouf.css'
const css = readFileSync(CSS, 'utf8')

/** The declarations of the first block matching `pattern`. */
const blockOf = (pattern) => {
  const match = pattern.exec(css)
  if (!match) return ''
  const start = css.indexOf('{', match.index)
  const end = css.indexOf('\n}', start)
  return end === -1 ? '' : css.slice(start + 1, end)
}

const declarations = (text) => {
  const out = new Map()
  for (const match of text.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(match[1], match[2].trim())
  return out
}

// `@theme` is the palette; `:root` aliases it and adds the semantic inks; the
// dark block overrides both. A theme is the merged map, not one block.
const theme = declarations(blockOf(/@theme\s*\{/))
const light = new Map([...theme, ...declarations(blockOf(/:root\s*\{/))])
const dark = new Map([...light, ...declarations(blockOf(/\[data-theme='dark'\],\s*\.dark\s*\{/))])

const HEX = /^#[0-9a-f]{6}$/i
const resolve = (tokens, name, depth = 0) => {
  const value = tokens.get(name)
  if (value === undefined || depth > 4) return null
  const reference = /^var\((--[\w-]+)\)$/.exec(value)
  if (reference) return resolve(tokens, reference[1], depth + 1)
  return HEX.test(value) ? value.toLowerCase() : null
}

const channel = (value) => {
  const v = value / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16)
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const ACCENTS = ['pink', 'purple', 'blue', 'mint', 'yellow', 'orange']

/** Every pair the components paint, with the WCAG floor it must clear. */
const PAIRS = [
  { which: 'body ink on the page', fg: '--ink', bg: '--bg', floor: 4.5 },
  { which: 'body ink on a cushion', fg: '--ink', bg: '--surface', floor: 4.5 },
  { which: 'secondary ink on the page', fg: '--muted', bg: '--bg', floor: 4.5 },
  { which: 'secondary ink on a cushion', fg: '--muted', bg: '--surface', floor: 4.5 },
  { which: 'code ink on the code slab', fg: '--code-ink', bg: '--code-surface', floor: 4.5 },
  { which: 'inverse ink on the inverse slab', fg: '--inverse-ink', bg: '--inverse-surface', floor: 4.5 },
  ...ACCENTS.flatMap((accent) => [
    { which: `ink on ${accent}`, fg: '--on-accent', bg: `--${accent}`, floor: 4.5 },
    { which: `secondary ink on ${accent}`, fg: '--on-accent-muted', bg: `--${accent}`, floor: 4.5 },
  ]),
  // A focus ring is the one boundary a component cannot lose: WCAG 1.4.11 asks
  // 3:1 against what it sits on.
  { which: 'focus ring on the page', fg: '--focus', bg: '--bg', floor: 3 },
  { which: 'focus ring on a cushion', fg: '--focus', bg: '--surface', floor: 3 },
]

let failures = 0
let worst = { ratio: Infinity, which: '' }
let measured = 0

for (const [name, tokens] of [
  ['light', light],
  ['dark', dark],
]) {
  if (!tokens.size) {
    failures += 1
    console.error(`contrast: ${name} theme has no tokens — the parser lost ${CSS}`)
    continue
  }
  for (const pair of PAIRS) {
    const fg = resolve(tokens, pair.fg)
    const bg = resolve(tokens, pair.bg)
    if (!fg || !bg) {
      failures += 1
      const raw = [pair.fg, pair.bg].map((token) => `${token}=${tokens.get(token) ?? 'undefined'}`).join(', ')
      console.error(
        `contrast:${name}: ${pair.which} is unmeasurable (${raw}) — RULES-09 refuses to guess after alpha or an unresolved var()`,
      )
      continue
    }
    const value = ratio(fg, bg)
    measured += 1
    if (value < worst.ratio) worst = { ratio: value, which: `${name}: ${pair.which}` }
    if (value < pair.floor) {
      failures += 1
      console.error(
        `contrast:${name}: ${pair.which} is ${value.toFixed(2)}:1 (${fg} on ${bg}), below its floor of ${pair.floor}`,
      )
    }
  }
}

if (failures) {
  console.error(`\ncontrast: ${failures} finding(s) — the palette is a measurement, not an opinion`)
  process.exit(1)
}

console.log(
  `contrast: ${measured} pair(s) across light and dark pass · tightest ${worst.ratio.toFixed(2)}:1 (${worst.which})`,
)
