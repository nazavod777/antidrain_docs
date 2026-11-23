/**
 * WCAG contrast gate for both themes.
 *
 * Colours are read out of the theme files rather than duplicated here, so editing a token and
 * forgetting to re-check is a failing build rather than a silent regression. Mirrors the intent of
 * the site's scripts/checkInteractionAffordances.mjs.
 *
 * WHAT IT READS, AND HOW. The three files that declare custom properties — tokens.css, light.css
 * and vp-bridge.css, in the order theme/index.ts imports them — are read the way the cascade reads
 * them, not searched as text:
 *
 *  - comments are removed before anything else, so a declaration quoted in a comment is never
 *    mistaken for a live one, and a commented-out one is never read — and a `/*` inside a quoted
 *    string is text, as it is to the browser;
 *  - only top-level rules count. `@media` blocks — forced colours, `prefers-contrast`, the width
 *    tiers — are conditional palettes, not the resting one, so a token declared only inside one of
 *    them is absent here and fails by name;
 *  - every top-level block with the theme's selector is merged in source order, last one wins, so
 *    a second `:root` block further down a file cannot override a value behind this check's back.
 *
 * The dark palette is every `:root` block. The light palette is the dark one plus every
 * `:root:not(.dark)` block, which outranks `:root` on specificity whatever the source order. A light
 * value this file cannot measure stays in the light palette as what it is — it never falls back to
 * the dark value underneath it — and the pair that reads it fails with the raw value in the message.
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SELF_TEST_FLAG = '--self-test'

const THEME = resolve(dirname(fileURLToPath(import.meta.url)), '../theme')

/** Import order from theme/index.ts. Order matters: within one selector, the later file wins. */
export const THEME_FILES = ['tokens.css', 'light.css', 'vp-bridge.css']
const DARK_SELECTOR = ':root'
const LIGHT_SELECTOR = ':root:not(.dark)'

const srgb = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
/**
 * `#` and six hex digits. Nothing else is a colour this file can measure — and six digits without
 * the `#` are not a colour at all: the browser drops the declaration, so it must fail, not pass.
 */
const SIX_DIGIT_HEX = /^#[0-9a-fA-F]{6}$/u
const luminance = (hex) => {
  // NaN rather than a throw, so the one place that decides — `check` below — can name the pair the
  // colour belongs to.
  if (typeof hex !== 'string' || !SIX_DIGIT_HEX.test(hex)) return NaN
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
  return 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b)
}
export const contrast = (fg, bg) => {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
  return (hi + 0.05) / (lo + 0.05)
}
export const flatten = (rgbTriplet, alpha, backdrop) => {
  const b = backdrop.replace('#', '')
  const bg = [0, 2, 4].map(i => parseInt(b.slice(i, i + 2), 16))
  return '#' + rgbTriplet
    .map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)).toString(16).padStart(2, '0'))
    .join('')
}

/* ------------------------------------------------------------------------------------------------
 * Reading CSS
 * ---------------------------------------------------------------------------------------------- */

/**
 * Comments out, strings kept: `/*` inside a quoted string is text, not the start of a comment, and
 * a comment is replaced by a space so the tokens either side stay apart. An unterminated comment
 * runs to the end of the sheet, as it does in CSS; an unterminated string is left for the block
 * reader to report.
 */
export const stripComments = (css) => {
  let out = ''
  let quote = null
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (quote) {
      out += ch
      if (ch === '\\' && i + 1 < css.length) out += css[++i]
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; out += ch; continue }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2)
      out += ' '
      if (end === -1) break
      i = end + 1
      continue
    }
    out += ch
  }
  return out
}

/**
 * Top-level rules as `{ selector, body }`, braces and quotes balanced. At-rules come back with
 * their prelude as the selector (`@media (…)`), which is how the reader below knows to skip them.
 */
export const topLevelRules = (css, whence = 'css') => {
  const rules = []
  let depth = 0
  let start = 0
  let bodyStart = -1
  let selector = ''
  let quote = null
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === '{') {
      if (depth === 0) { selector = css.slice(start, i).trim(); bodyStart = i + 1 }
      depth++
    } else if (ch === '}') {
      depth--
      if (depth < 0) throw new Error(`${whence}: an unmatched } at offset ${i}`)
      if (depth === 0) { rules.push({ selector, body: css.slice(bodyStart, i) }); start = i + 1 }
    } else if (ch === ';' && depth === 0) {
      start = i + 1 // a statement at-rule (`@import …;`) has no block
    }
  }
  if (depth !== 0 || quote) throw new Error(`${whence}: an unclosed block or string`)
  return rules
}

/** Custom-property declarations in one block body, last one wins. Whitespace runs collapse. */
export const parseDeclarations = (body, whence = 'css') => {
  const out = {}
  let depth = 0
  let quote = null
  let start = 0
  const take = (text) => {
    const colon = text.indexOf(':')
    if (colon === -1) return
    const name = text.slice(0, colon).trim()
    if (!name.startsWith('--')) return
    out[name.slice(2)] = text.slice(colon + 1).trim().replace(/\s+/g, ' ')
  }
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(') depth++
    else if (ch === ')') depth--
    else if (ch === '{') throw new Error(`${whence}: a nested block, which this reader does not model`)
    else if (ch === ';' && depth === 0) { take(body.slice(start, i)); start = i + 1 }
  }
  take(body.slice(start))
  return out
}

/**
 * Every custom property the top-level blocks with `selector` declare, merged in source order. A
 * selector list matches when any of its parts is exactly `selector`. `required` makes a file that
 * has no such block an error — a theme file that lost its block is not an empty palette.
 */
export const readDeclarations = (css, selector, whence, { required = true } = {}) => {
  const out = {}
  let found = false
  for (const rule of topLevelRules(stripComments(css), whence)) {
    if (rule.selector.startsWith('@')) continue
    if (!rule.selector.split(',').map((part) => part.trim()).includes(selector)) continue
    found = true
    Object.assign(out, parseDeclarations(rule.body, `${whence} ${selector}`))
  }
  if (required && !found) throw new Error(`${selector} not found in ${whence}`)
  return out
}

/* ------------------------------------------------------------------------------------------------
 * Resolving what a token paints
 * ---------------------------------------------------------------------------------------------- */

const VAR_REFERENCE = /^var\(\s*--([\w-]+)\s*\)$/u
/** Longer than any real alias chain; a cycle is caught by name before it gets here. */
const MAX_ALIAS_HOPS = 8

/**
 * Follows a chain of bare `var(--x)` aliases to the value at its end: `{ value, chain }`, or
 * `{ error, chain }` when a link is undeclared or the chain loops. A `var()` with a fallback is not
 * an alias and comes back as a value, which the colour reader then refuses by name.
 */
export const resolveToken = (palette, name) => {
  const chain = [name]
  let value = palette[name]
  for (let hop = 0; ; hop++) {
    if (value === undefined) {
      const missing = chain.at(-1)
      return { error: chain.length > 1 ? `${trail(chain)} ends at --${missing}, which is not declared` : `--${missing} is not declared`, chain }
    }
    const alias = value.match(VAR_REFERENCE)
    if (!alias) return { value, chain }
    if (chain.includes(alias[1]) || hop >= MAX_ALIAS_HOPS) {
      return { error: `${trail([...chain, alias[1]])} does not end: an alias cycle`, chain }
    }
    chain.push(alias[1])
    value = palette[alias[1]]
  }
}

const trail = (chain) => chain.map((n) => `--${n}`).join(' → ')

/** A translucent colour value — measured against nothing, it says nothing about contrast. */
const TRANSLUCENT = /^(?:rgba|hsla)\(|^transparent$|^#[0-9a-f]{8}$|\/\s*[\d.]+%?\s*\)$/iu

/** `{ hex }` for an opaque six-digit colour at the end of the chain, `{ error }` naming why not. */
export const readColour = (palette, name) => {
  const r = resolveToken(palette, name)
  if (r.error) return { error: r.error }
  if (SIX_DIGIT_HEX.test(r.value)) return { hex: r.value }
  const via = r.chain.length > 1 ? ` (${trail(r.chain)})` : ''
  return {
    error: TRANSLUCENT.test(r.value)
      ? `--${name}${via} is "${r.value}", a translucent colour; this check measures opaque six-digit hex only`
      : `--${name}${via} is "${r.value}", which this check cannot measure — write it as six-digit hex`,
  }
}

const TRIPLET = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/u
export const readTriplet = (palette, name) => {
  const r = resolveToken(palette, name)
  if (r.error) return { error: r.error }
  const m = r.value.match(TRIPLET)
  const channels = m ? m.slice(1).map(Number) : []
  if (!m || channels.some((v) => v > 255)) return { error: `--${name} is ${r.value}, not an "r, g, b" triplet` }
  return { triplet: channels }
}

const TINT = /^rgba\(\s*var\(\s*--([\w-]+)\s*\)\s*,\s*([\d.]+)\s*\)$/u
/**
 * A tint composed from a channel triplet: `rgba(var(--color-x-rgb), alpha)`. The alpha must be in
 * (0, 1] — a zero tint is no surface at all, and anything above one is not a CSS alpha.
 */
export const readTint = (palette, name) => {
  const r = resolveToken(palette, name)
  if (r.error) return { error: r.error }
  const m = r.value.match(TINT)
  const alpha = m ? Number(m[2]) : NaN
  if (!m || !(alpha > 0 && alpha <= 1)) {
    return { error: `--${name} is ${r.value}, not rgba(var(--color-<family>-rgb), alpha) with 0 < alpha <= 1` }
  }
  const channels = readTriplet(palette, m[1])
  if (channels.error) return { error: channels.error }
  return { source: m[1], alpha, triplet: channels.triplet }
}

/** Space-separated components at the top level: a space inside `rgba( … )` does not split. */
const splitComponents = (value) => {
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of value) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (/\s/u.test(ch) && depth === 0) {
      if (current) parts.push(current)
      current = ''
    } else current += ch
  }
  if (current) parts.push(current)
  return parts
}

/**
 * The components of a shorthand with every bare `var(--x)` substituted, the way the browser
 * substitutes before it parses: a variable may hold one component or several. Each component
 * remembers the custom property it came out of, so a message can say where a bad colour lives.
 */
const expandComponents = (palette, value, seen) => {
  const out = []
  for (const part of splitComponents(value)) {
    const reference = part.match(VAR_REFERENCE)
    if (!reference) { out.push({ text: part, from: seen.at(-1) }); continue }
    const name = reference[1]
    if (seen.includes(name) || seen.length > MAX_ALIAS_HOPS) {
      return { error: `${trail([...seen, name])} does not end: an alias cycle` }
    }
    if (palette[name] === undefined) return { error: `${trail(seen)} reads --${name}, which is not declared` }
    const inner = expandComponents(palette, palette[name], [...seen, name])
    if (inner.error) return inner
    out.push(...inner.components)
  }
  return { components: out }
}

/** `outline-style` keywords. `none` and `hidden` draw nothing; `auto` is the browser's own ring. */
const VISIBLE_RING_STYLES = new Set(['solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset'])
const RING_STYLES = new Set([...VISIBLE_RING_STYLES, 'none', 'hidden', 'auto'])
/** `outline-width` keywords, at the widths Chromium draws them. */
const RING_WIDTH_KEYWORDS = { thin: 1, medium: 3, thick: 5 }
const PX_LENGTH = /^(\d+(?:\.\d+)?)px$/u
const OTHER_LENGTH = /^[\d.]+[a-z%]+$/iu
/** What the shorthand sets when a component is left out: `medium` width; style `none`. */
const DEFAULT_RING_WIDTH_PX = RING_WIDTH_KEYWORDS.medium

/**
 * The focus ring as the browser paints it. Components draw `outline: var(--focus-ring)`, so the
 * shape is what gets measured, read the way the `outline` shorthand is parsed: every variable
 * substituted, then each component taken as a width, a style or a colour, at most one of each. A
 * second of any kind makes the shorthand invalid, and an invalid `outline` draws no ring at all —
 * so does a zero width, a style of `none`, and a shape that reads an undeclared variable.
 */
export const readRing = (palette) => {
  const r = resolveToken(palette, 'focus-ring')
  if (r.error) return { error: r.error }
  const expanded = expandComponents(palette, palette['focus-ring'], ['focus-ring'])
  if (expanded.error) return { error: expanded.error }
  const shape = expanded.components.map((c) => c.text).join(' ')
  const said = `--focus-ring is "${r.value}"${shape === r.value ? '' : ` (${shape})`}`

  const found = { width: [], style: [], colour: [] }
  for (const component of expanded.components) {
    const text = component.text.toLowerCase()
    if (RING_STYLES.has(text)) found.style.push(component)
    else if (PX_LENGTH.test(text) || text === '0' || text in RING_WIDTH_KEYWORDS) found.width.push(component)
    else if (OTHER_LENGTH.test(text)) return { error: `${said}: a width of ${component.text}, which this check does not convert — write it in px` }
    else found.colour.push(component)
  }
  for (const [kind, list] of Object.entries(found)) {
    if (list.length > 1) {
      return { error: `${said}: ${list.length} ${kind} components, which makes the shorthand invalid, so the browser draws no ring` }
    }
  }

  const [width] = found.width
  const px = width === undefined
    ? DEFAULT_RING_WIDTH_PX
    : width.text in RING_WIDTH_KEYWORDS ? RING_WIDTH_KEYWORDS[width.text] : Number.parseFloat(width.text)
  if (!(px >= 1)) return { error: `${said}: a width of ${width.text}, so no ring of at least 1px is drawn` }

  const style = found.style[0]?.text.toLowerCase()
  if (style === 'auto') return { error: `${said}: outline-style auto is the browser's own ring, in a colour this check cannot measure` }
  if (!VISIBLE_RING_STYLES.has(style)) return { error: `${said}: with no visible line style` }

  const [colour] = found.colour
  if (!colour) return { error: `${said}: no colour, so the browser picks one this check cannot measure` }
  if (SIX_DIGIT_HEX.test(colour.text)) return { hex: colour.text }
  const where = colour.from === 'focus-ring' ? '' : ` (from --${colour.from})`
  return TRANSLUCENT.test(colour.text)
    ? { error: `--focus-ring is built from a translucent colour: ${colour.text}${where}` }
    : { error: `--focus-ring colour "${colour.text}"${where} is not something this check can measure — write it as six-digit hex` }
}

/**
 * A surface that may be written either way VitePress allows: an opaque colour, measured as it is,
 * or a tint composed from a channel triplet, flattened onto the backdrop it is painted over.
 */
export const readSurface = (palette, name, backdrop) => {
  const opaque = readColour(palette, name)
  if (opaque.hex) return opaque
  const tint = readTint(palette, name)
  if (!tint.error) {
    if (backdrop.error) return { error: `the backdrop under --${name}: ${backdrop.error}` }
    return { hex: flatten(tint.triplet, tint.alpha, backdrop.hex) }
  }
  const r = resolveToken(palette, name)
  if (r.error) return { error: r.error }
  return { error: `--${name} is "${r.value}", neither six-digit hex nor rgba(var(--color-<family>-rgb), alpha) with 0 < alpha <= 1` }
}

/* ------------------------------------------------------------------------------------------------
 * The pairs
 * ---------------------------------------------------------------------------------------------- */

const BODY = 4.5      // WCAG 1.4.3 normal text
const NON_TEXT = 3    // WCAG 1.4.11 UI components and focus indicators

/** Surfaces that body copy can legitimately land on. */
const surfaceKeys = ['bg-primary', 'bg-secondary', 'bg-card', 'bg-card-hover']
/** Foregrounds that carry readable text. */
const textKeys = [
  'text-primary', 'text-secondary', 'text-muted',
  'danger-text', 'warning-text', 'success-text',
]

/**
 * The whole check, as a pure function of the two palettes: `dark` is everything `:root` declares,
 * `light` only what `:root:not(.dark)` overrides on top of it. Returns how many pairs were
 * measured, and throws naming every one that falls short or could not be measured.
 */
export const assertContrast = ({ tokens }) => {
  const failures = []
  let measured = 0
  const check = (label, fg, bg, need) => {
    measured++
    // An unmeasurable colour is its own failure, never a pass: every comparison against NaN is
    // false, so `r < need` would read a colour nobody measured as a colour that clears the bar.
    const unreadable = [fg, bg].find((side) => side.error)
    if (unreadable) {
      failures.push(`${label}: unparseable colour — ${unreadable.error}; no ratio was measured`)
      return
    }
    const r = contrast(fg.hex, bg.hex)
    if (r < need) failures.push(`${label}: ${r.toFixed(2)}:1 (need ${need}:1) — ${fg.hex} on ${bg.hex}`)
  }
  /** A tint flattened onto an opaque backdrop, or the reason it cannot be. */
  const onTint = (tint, backdrop) => {
    if (tint.error) return tint
    if (backdrop.error) return { error: `the backdrop under the tint: ${backdrop.error}` }
    return { hex: flatten(tint.triplet, tint.alpha, backdrop.hex) }
  }

  for (const [themeName, palette] of [['dark', tokens.dark], ['light', { ...tokens.dark, ...tokens.light }]]) {
    const color = (key) => readColour(palette, `color-${key}`)
    const token = (key) => readColour(palette, key)
    // No fallback to the fill: the site owns --color-accent-text, and a theme that lost it must
    // fail by name rather than be measured against a colour it does not paint.
    const accentText = color('accent-text')
    const ring = readRing(palette)

    for (const s of surfaceKeys) {
      const bg = color(s)
      for (const f of textKeys) check(`${themeName} ${f} on ${s}`, color(f), bg, BODY)
      check(`${themeName} accent-text on ${s}`, accentText, bg, BODY)
      // The focus ring is drawn on top of whatever surface the control sits on.
      check(`${themeName} focus ring on ${s}`, ring, bg, NON_TEXT)
      // VitePress reads --vp-c-brand-2 as the hover colour of link TEXT — prose links, callout
      // links, the doc footer, the flyout — so it is text, and the bridge must not point it at a
      // fill.
      check(`${themeName} link hover text (--vp-c-brand-2) on ${s}`, token('vp-c-brand-2'), bg, BODY)
    }

    // Accent-filled control: the ink must be readable at rest and on hover.
    const ink = color('text-on-accent')
    check(`${themeName} on-accent ink on accent`, ink, color('accent'), BODY)
    check(`${themeName} on-accent ink on accent-hover`, ink, color('accent-hover'), BODY)

    // Callout: the mono title sits on the -dim tint composed from the triplet, at the family's own
    // alpha (the site's accent tint is 0.12 and its warning tint 0.09, so no shared value is right).
    const backdrop = color('bg-primary')
    for (const family of ['danger', 'warning', 'success', 'accent']) {
      const label = `${themeName} ${family} callout title on its dim tint`
      const tint = readTint(palette, `color-${family}-dim`)
      if (!tint.error && tint.source !== `color-${family}-rgb`) {
        failures.push(`${label}: --color-${family}-dim is composed from --${tint.source}, not --color-${family}-rgb`)
        continue
      }
      const title = family === 'accent' ? accentText : color(`${family}-text`)
      check(label, title, onTint(tint, backdrop), BODY)
    }

    // A link inside inline code, hovered: its text on the inline-code surface, which is a tint
    // over the page here and may be an opaque colour.
    check(
      `${themeName} code link hover text (--vp-code-link-hover-color) on the inline-code surface`,
      token('vp-code-link-hover-color'),
      readSurface(palette, 'vp-code-bg', backdrop),
      BODY,
    )

    // The selected local-search result is marked by its border, so the border is a control
    // boundary at 3:1. A result paints no fill of its own — VitePress reads
    // `--vp-local-search-result-selected-bg` only as the end of its truncation gradient — so the
    // dialog is what lies on both sides of the border. check:layout measures the painted stack.
    check(
      `${themeName} search selected border on the search dialog`,
      token('vp-local-search-result-selected-border'),
      token('vp-local-search-bg'),
      NON_TEXT,
    )
  }

  if (failures.length) {
    throw new Error(
      ['Contrast check FAILED:', '']
        .concat(failures.map((f) => `  ${f}`))
        .concat('', `${failures.length} failure(s).`)
        .join('\n'),
    )
  }

  return measured
}

/**
 * The page colour of the default (dark) theme: `--color-bg-primary` in the dark palette this check
 * measures — the top-level `:root` blocks of every theme file merged in import order, aliases
 * followed across files — as six-digit hex. `sources` maps each of THEME_FILES to its text.
 * config.ts paints the browser's own chrome (`theme-color`) with it. Read the way this file reads
 * every token — comments gone, `@media` blocks skipped, whitespace around the colon and the value
 * allowed — because a pattern match on the raw text took the first `--color-bg-primary: #…` it saw,
 * a comment included, and missed a declaration written `--color-bg-primary : #0c0d10 ;`. And read
 * from all three files, because tokens.css alone failed the build on a value the browser resolves:
 * `var(--vp-c-bg-alt)`, declared in vp-bridge.css. It fails only when the value is truly not there —
 * undeclared in every file, or not a hex colour at the end of its chain.
 */
export const readPageColour = (sources) => {
  const { hex, error } = readColour(readThemePalettes(sources).dark, 'color-bg-primary')
  if (error) throw new Error(`the page colour for theme-color, read from ${THEME_FILES.join(', ')}: ${error}`)
  return hex
}

/** Both palettes, read from the theme files in import order. */
export const readThemePalettes = (sources) => {
  const dark = {}
  const light = {}
  for (const file of THEME_FILES) {
    const css = sources[file]
    if (typeof css !== 'string') throw new Error(`${file} was not read`)
    // tokens.css and vp-bridge.css must carry the resting palette; light.css must carry the light one.
    Object.assign(dark, readDeclarations(css, DARK_SELECTOR, file, { required: file !== 'light.css' }))
    Object.assign(light, readDeclarations(css, LIGHT_SELECTOR, file, { required: file === 'light.css' }))
  }
  return { dark, light }
}

/* ------------------------------------------------------------------------------------------------
 * Self-test
 * ---------------------------------------------------------------------------------------------- */

function expectFailure(handler, expectedFragment, description) {
  try {
    handler()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (!message.includes(expectedFragment)) {
      throw new Error(
        `Contrast check self-test failed: ${description} reported ${JSON.stringify(message)}`,
      )
    }

    return
  }

  throw new Error(`Contrast check self-test failed: ${description} was accepted`)
}

/** Two themes x (4 surfaces x (6 text + accent text + focus ring + link hover) + 2 inks + 4 callout
 *  titles + code link hover + the search border). A drop here means a rule stopped being measured. */
const EXPECTED_PAIRS = 2 * (4 * 9 + 2 + 4 + 1 + 1)

function runSelfTest() {
  // The maths first: black on white is WCAG's 21:1 ceiling, and a colour against itself is the 1:1
  // floor. A ratio function that drifted would make every assertion below meaningless.
  if (Math.abs(contrast('#000000', '#ffffff') - 21) > 0.001) {
    throw new Error(`Contrast check self-test failed: black on white measured ${contrast('#000000', '#ffffff')}`)
  }
  if (Math.abs(contrast('#123456', '#123456') - 1) > 0.001) {
    throw new Error('Contrast check self-test failed: a colour against itself is not 1:1')
  }
  // 8% of white over black composites to #141414, not to white.
  if (flatten([255, 255, 255], 0.08, '#000000') !== '#141414') {
    throw new Error(`Contrast check self-test failed: flatten produced ${flatten([255, 255, 255], 0.08, '#000000')}`)
  }

  // --- the reader -------------------------------------------------------------------------------
  const read = readDeclarations(
    [
      ':root { --color-accent: #00ff00; --ignored-plain: 1px; color: red;',
      '  /* --color-accent: #000000; a declaration quoted in a comment is not live */',
      "  --color-focus-ring: var(--color-accent); --content: ';{'; }",
      '@media (forced-colors: active) { :root { --focus-ring: 2px solid Highlight; } }',
      '.other { --color-accent: #0000ff; }',
      ':root, .also { --color-later: #111111; }',
      ':root { --color-accent: #ff0000; }',
    ].join('\n'),
    ':root',
    'fixture',
  )
  const expected = {
    'color-accent': '#ff0000', // the later top-level :root block wins
    'ignored-plain': '1px',
    'color-focus-ring': 'var(--color-accent)',
    content: "';{'",
    'color-later': '#111111',
  }
  if (JSON.stringify(read) !== JSON.stringify(expected)) {
    throw new Error(`Contrast check self-test failed: readDeclarations produced ${JSON.stringify(read)}`)
  }
  if ('focus-ring' in read) {
    throw new Error('Contrast check self-test failed: a declaration inside @media was read as resting')
  }
  if (stripComments('a /* b */ c /* unterminated').replace(/\s+/g, ' ').trim() !== 'a c') {
    throw new Error('Contrast check self-test failed: stripComments')
  }
  // `/*` inside a string is text. Read as a comment opener, it swallows the rest of the block.
  const quoted = readDeclarations(':root { --marker: "/*"; --other: \'a \\\' /* b\'; --after: #123456; /* real */ }', ':root', 'fixture')
  if (quoted.marker !== '"/*"' || quoted.after !== '#123456' || quoted.other !== "'a \\' /* b'") {
    throw new Error(`Contrast check self-test failed: a comment opener inside a string was read as a comment — ${JSON.stringify(quoted)}`)
  }
  // The page colour config.ts paints the browser chrome with — the two inputs that fooled the
  // pattern match it replaced, an alias within a file and one into another theme file, a later
  // `:root` block, a value only inside @media — and the two cases where there is truly none.
  const theme = (tokens, bridge = ':root {}') => ({ 'tokens.css': tokens, 'light.css': ':root:not(.dark) {}', 'vp-bridge.css': bridge })
  for (const [sources, want, description] of [
    [theme('/* Example: --color-bg-primary: #abcdef; */\n:root { --color-bg-primary: #0c0d10; }'), '#0c0d10', 'a declaration quoted in a comment above the live one'],
    [theme(':root {\n  --color-bg-primary : #0c0d10 ;\n}'), '#0c0d10', 'whitespace around the colon and the value'],
    [theme(':root { --color-bg-primary: var(--page); --page: #101112; }'), '#101112', 'an alias'],
    [theme(':root { --color-bg-secondary: #0c0d10; --color-bg-primary: #ffffff; }\n:root { --color-bg-primary: var(--vp-c-bg-alt); }', ':root { --vp-c-bg-alt: var(--color-bg-secondary); }'), '#0c0d10', 'an alias into vp-bridge.css'],
    [theme(':root { --color-bg-primary: #0c0d10; }\n:root { --color-bg-primary: #0c0d11; }'), '#0c0d11', 'a later :root block'],
    [theme(':root { --color-bg-primary: #0c0d10; }\n@media (forced-colors: active) { :root { --color-bg-primary: #ffffff; } }'), '#0c0d10', 'a forced-colours override'],
  ]) {
    const read = readPageColour(sources)
    if (read !== want) throw new Error(`Contrast check self-test failed: readPageColour read ${read} from ${description}, not ${want}`)
  }
  expectFailure(() => readPageColour(theme(':root { --color-bg-primary: Canvas; }')), 'write it as six-digit hex', 'a page colour that is no hex')
  expectFailure(() => readPageColour(theme(':root { --color-text: #ffffff; }')), '--color-bg-primary is not declared', 'theme files with no page colour')
  expectFailure(() => readPageColour(theme(':root { --color-bg-primary: var(--vp-c-bg-alt); }')), 'ends at --vp-c-bg-alt, which is not declared', 'an alias declared in no theme file')
  expectFailure(
    () => readDeclarations('.something {}', ':root', 'fixture'),
    ':root not found in fixture',
    'a theme file that lost its :root block',
  )
  expectFailure(
    () => readDeclarations(':root { --a: #000000;', ':root', 'fixture'),
    'fixture: an unclosed block or string',
    'a sheet with an unclosed block',
  )
  if (
    resolveToken({ a: 'var(--b)', b: 'var(--c)', c: '#123456' }, 'a').value !== '#123456' ||
    !resolveToken({ a: 'var(--b)', b: 'var(--a)' }, 'a').error?.includes('alias cycle') ||
    !resolveToken({ a: 'var(--missing)' }, 'a').error?.includes('--missing, which is not declared')
  ) {
    throw new Error('Contrast check self-test failed: resolveToken does not follow, or does not stop')
  }

  // --- a palette that passes everything -----------------------------------------------------------
  // White ink on black surfaces, black ink on a white fill, every VitePress state routed through an
  // alias the way vp-bridge.css routes it, and each family at its own alpha.
  const passing = {
    'color-bg-primary': '#000000',
    'color-bg-secondary': '#000000',
    'color-bg-card': '#000000',
    'color-bg-card-hover': '#000000',
    'color-text-primary': '#ffffff',
    'color-text-secondary': '#ffffff',
    'color-text-muted': '#ffffff',
    'color-danger-text': '#ffffff',
    'color-warning-text': '#ffffff',
    'color-success-text': '#ffffff',
    'color-accent-text': '#ffffff',
    'color-accent': '#ffffff',
    'color-accent-hover': '#ffffff',
    'color-text-on-accent': '#000000',
    'color-focus-ring': 'var(--color-accent-text)',
    'focus-ring': '2px solid var(--color-focus-ring)',
    'color-danger-rgb': '255, 255, 255',
    'color-warning-rgb': '255, 255, 255',
    'color-success-rgb': '255, 255, 255',
    'color-accent-rgb': '255, 255, 255',
    'color-danger-dim': 'rgba(var(--color-danger-rgb), 0.08)',
    'color-warning-dim': 'rgba(var(--color-warning-rgb), 0.09)',
    'color-success-dim': 'rgba(var(--color-success-rgb), 0.08)',
    'color-accent-dim': 'rgba(var(--color-accent-rgb), 0.12)',
    'vp-c-brand-2': 'var(--color-accent-text)',
    'vp-code-link-hover-color': 'var(--color-accent-text)',
    'vp-code-bg': 'var(--color-accent-dim)',
    'vp-local-search-bg': 'var(--color-bg-card)',
    'vp-local-search-result-selected-border': 'var(--color-accent-text)',
  }
  const run = (dark, light = {}) => assertContrast({ tokens: { dark, light } })
  const measured = run(passing)
  if (measured !== EXPECTED_PAIRS) {
    throw new Error(`Contrast check self-test failed: expected ${EXPECTED_PAIRS} measured pairs, saw ${measured}`)
  }

  // --- each rule, broken on purpose ---------------------------------------------------------------
  const cases = [
    // The ratio is part of the expectation on purpose: a label alone is also a prefix of the
    // unparseable-colour message, so the case would stay green while proving something else.
    [{ dark: { 'color-text-muted': '#111111' } }, 'dark text-muted on bg-primary: 1.11:1 (need 4.5:1)', 'body copy that fell below 4.5:1'],
    [{ light: { 'color-accent': '#010101' } }, 'light on-accent ink on accent: 1.01:1', 'a light-theme accent that swallowed its own ink'],
    // The hover fill is measured as itself, not as the resting fill.
    [{ dark: { 'color-accent-hover': '#010101' } }, 'dark on-accent ink on accent-hover: 1.01:1', 'an accent hover fill that swallows the ink'],
    [{ dark: { 'color-text-on-accent': '#fefefe' } }, 'dark on-accent ink on accent: 1.0', 'an on-accent ink read from the theme that matches its fill'],
    [{ dark: { 'color-text-secondary': '#fff' } }, 'dark text-secondary on bg-primary: unparseable colour', 'a shorthand hex'],
    [{ drop: 'color-text-muted' }, 'dark text-muted on bg-primary: unparseable colour — --color-text-muted is not declared', 'a token that is not declared'],
    [{ drop: 'color-accent-text' }, 'dark accent-text on bg-primary: unparseable colour', 'a theme without --color-accent-text'],
    // A light override this file cannot read must fail as itself, never fall back to the dark value.
    [{ light: { 'color-text-on-accent': 'rgb(0 168 139)' } }, 'light on-accent ink on accent: unparseable colour — --color-text-on-accent is "rgb(0 168 139)"', 'a light override in modern rgb() syntax'],
    [{ light: { 'color-danger-dim': 'rgb(205 49 60 / 99%)' } }, 'light danger callout title on its dim tint: unparseable colour — --color-danger-dim is rgb(205 49 60 / 99%)', 'a light tint in modern rgb() syntax'],
    // The ring as painted: its shape, its colour through the chain, and its presence at rest.
    [{ dark: { 'color-ring-shade': '#050505', 'color-focus-ring': 'var(--color-ring-shade)' } }, 'dark focus ring on bg-primary: 1.03:1 (need 3:1)', 'a ring colour that does not clear 3:1'],
    [{ dark: { 'focus-ring': '2px solid var(--color-missing)' } }, 'dark focus ring on bg-primary: unparseable colour — --focus-ring reads --color-missing, which is not declared', 'a ring shape that reads an undeclared variable'],
    [{ dark: { 'ring-width': 'var(--color-missing)', 'focus-ring': 'var(--ring-width) solid var(--color-focus-ring)' } }, '--focus-ring → --ring-width reads --color-missing, which is not declared', 'a ring width that reads an undeclared variable'],
    [{ drop: 'focus-ring' }, 'dark focus ring on bg-primary: unparseable colour — --focus-ring is not declared', 'a ring declared only inside a conditional block'],
    [{ dark: { 'focus-ring': 'none' } }, 'with no visible line style', 'a ring that draws nothing'],
    // The shorthand as the browser parses it: one of each kind, a real width, a colour of its own.
    [{ dark: { 'focus-ring': '0px solid var(--color-focus-ring)' } }, 'dark focus ring on bg-primary: unparseable colour — --focus-ring is "0px solid var(--color-focus-ring)" (0px solid #ffffff): a width of 0px', 'a 0px ring'],
    [{ dark: { 'ring-width': '0', 'focus-ring': 'var(--ring-width) solid var(--color-focus-ring)' } }, 'a width of 0, so no ring', 'a zero ring width behind a variable'],
    [{ dark: { 'focus-ring': '2px solid solid var(--color-focus-ring)' } }, '2 style components, which makes the shorthand invalid', 'a ring with its style written twice'],
    [{ dark: { 'focus-ring': '2px 3px solid var(--color-focus-ring)' } }, '2 width components, which makes the shorthand invalid', 'a ring with two widths'],
    [{ dark: { 'focus-ring': '2px solid #ffffff #ffffff' } }, '2 colour components, which makes the shorthand invalid', 'a ring with two colours'],
    [{ dark: { 'focus-ring': '2px solid' } }, 'no colour, so the browser picks one', 'a ring with no colour of its own'],
    [{ dark: { 'focus-ring': '0.2em solid var(--color-focus-ring)' } }, 'a width of 0.2em, which this check does not convert', 'a ring width in em'],
    [{ dark: { 'focus-ring': '2px auto var(--color-focus-ring)' } }, "outline-style auto is the browser's own ring", 'a ring drawn as outline-style auto'],
    [{ dark: { 'focus-ring': '2px solid var(--color-focus-ring, #ffffff)' } }, 'is not something this check can measure', 'a ring colour behind a var() fallback'],
    // Six digits without the `#` are not a colour: the browser drops the declaration.
    [{ dark: { 'color-accent-text': 'ffffff' } }, 'dark accent-text on bg-primary: unparseable colour — --color-accent-text is "ffffff"', 'a hex colour without its #'],
    [{ dark: { 'color-focus-ring': 'ffffff' } }, 'dark focus ring on bg-primary: unparseable colour — --focus-ring colour "ffffff" (from --color-focus-ring)', 'a ring colour without its #'],
    [{ dark: { 'focus-ring': '2px none var(--color-focus-ring)' } }, 'with no visible line style', 'a ring with an invisible style'],
    [{ light: { 'focus-ring': '2px solid rgba(0, 0, 0, 0.02)' } }, 'light focus ring on bg-primary: unparseable colour — --focus-ring is built from a translucent colour', 'a light ring written as a translucent literal'],
    [{ light: { 'color-focus-ring': 'var(--color-accent-dim)' } }, 'light focus ring on bg-primary: unparseable colour — --focus-ring is built from a translucent colour', 'a ring colour pointed at a translucent token'],
    [{ dark: { 'color-focus-ring': 'var(--color-focus-ring)' } }, 'alias cycle', 'an alias that points at itself'],
    // The callout tint, per family and per alpha.
    [{ dark: { 'color-warning-dim': 'rgba(var(--color-danger-rgb), 0.08)' } }, 'dark warning callout title on its dim tint: --color-warning-dim is composed from --color-danger-rgb', 'a -dim token composed from another family'],
    [{ dark: { 'color-warning-dim': 'rgba(var(--color-warning-rgb), 0)' } }, 'dark warning callout title on its dim tint: unparseable colour — --color-warning-dim is rgba(var(--color-warning-rgb), 0), not rgba', 'a zero alpha'],
    [{ dark: { 'color-success-dim': 'rgba(var(--color-success-rgb), 1.5)' } }, 'not rgba(var(--color-<family>-rgb), alpha) with 0 < alpha <= 1', 'an alpha above one'],
    [{ dark: { 'color-success-rgb': '#ffffff' } }, 'dark success callout title on its dim tint: unparseable colour — --color-success-rgb is #ffffff, not an "r, g, b" triplet', 'a triplet written as hex'],
    [{ drop: 'color-bg-primary' }, 'dark danger callout title on its dim tint: unparseable colour — the backdrop under the tint: --color-bg-primary is not declared', 'no backdrop for the tint'],
    // The VitePress states.
    [{ dark: { 'vp-c-brand-2': 'var(--color-ink-like)', 'color-ink-like': '#030303' } }, 'dark link hover text (--vp-c-brand-2) on bg-primary: 1.02:1', 'a link hover colour that sinks into the page'],
    [{ dark: { 'vp-code-link-hover-color': '#202020' } }, 'dark code link hover text (--vp-code-link-hover-color) on the inline-code surface', 'a code link hover colour too close to its tint'],
    // #777777 clears 4.5:1 on the black page (4.69) and not on the tint over it (#1f1f1f, 3.68): it
    // fails only if the tint is what is measured, and only at the text threshold, not at 3:1.
    [{ dark: { 'vp-code-link-hover-color': '#777777' } }, 'dark code link hover text (--vp-code-link-hover-color) on the inline-code surface: 3.68:1 (need 4.5:1) — #777777 on #1f1f1f', 'a code link hover colour read on the page instead of the tint, or at 3:1'],
    // An opaque inline-code surface is measured as itself: 2.82:1 on #333333.
    [{ dark: { 'vp-code-link-hover-color': '#777777', 'vp-code-bg': '#333333' } }, 'on the inline-code surface: 2.82:1 (need 4.5:1) — #777777 on #333333', 'an opaque inline-code surface'],
    [{ dark: { 'vp-code-bg': 'rgb(0 0 0)' } }, '--vp-code-bg is "rgb(0 0 0)", neither six-digit hex nor rgba', 'an inline-code surface in neither form'],
    // The inline-code tint at its own alpha: white at 0.5 over the black page is #808080, and white
    // text on it is 3.95:1. A reader that used any fixed alpha (0.12 gives #1f1f1f) passes this.
    [{ dark: { 'vp-code-bg': 'rgba(var(--color-accent-rgb), 0.5)' } }, 'on the inline-code surface: 3.95:1 (need 4.5:1) — #ffffff on #808080', "the inline-code tint's own alpha"],
    [{ dark: { 'vp-local-search-result-selected-border': 'var(--color-accent-dim)' } }, 'dark search selected border on the search dialog: unparseable colour — --vp-local-search-result-selected-border (--vp-local-search-result-selected-border → --color-accent-dim) is "rgba(var(--color-accent-rgb), 0.12)", a translucent colour', 'a translucent selected-result border'],
    [{ dark: { 'vp-local-search-bg': '#f0f0f0' } }, 'dark search selected border on the search dialog: 1.1', 'a selected border lost against the dialog'],
  ]
  for (const [{ dark = {}, light = {}, drop }, fragment, description] of cases) {
    const base = { ...passing }
    if (drop) delete base[drop]
    expectFailure(() => run({ ...base, ...dark }, light), fragment, description)
  }

  // A width behind a variable, a keyword width and a width left out (medium, 3px) all draw a ring,
  // and so does an opaque inline-code surface, aliased the way a theme would alias it.
  for (const [what, extra] of [
    ['a ring width behind a variable', { 'ring-width': '2px', 'focus-ring': 'var(--ring-width) solid var(--color-focus-ring)' }],
    ['a ring whose shape is one variable', { 'ring-shape': '2px solid', 'focus-ring': 'var(--ring-shape) var(--color-focus-ring)' }],
    ['a keyword ring width', { 'focus-ring': 'thin solid var(--color-focus-ring)' }],
    ['a ring with its width left to the default', { 'focus-ring': 'solid var(--color-focus-ring)' }],
    ['an opaque inline-code surface', { 'vp-code-bg': 'var(--color-bg-card)' }],
  ]) {
    let measured
    try {
      measured = run({ ...passing, ...extra })
    } catch (error) {
      throw new Error(`Contrast check self-test failed: ${what} was rejected — ${error instanceof Error ? error.message : String(error)}`)
    }
    if (measured !== EXPECTED_PAIRS) throw new Error(`Contrast check self-test failed: ${what} measured ${measured} pairs`)
  }

  // Every surface is measured as itself: break each one alone and its own pairs must fail. A check
  // that measured every pair on the first surface passes three of these.
  for (const surface of surfaceKeys) {
    expectFailure(
      () => run({ ...passing, [`color-${surface}`]: '#f0f0f0' }),
      `dark text-primary on ${surface}: 1.14:1 (need 4.5:1)`,
      `white copy on a near-white ${surface}`,
    )
  }

  // Every family's alpha is its own: at full strength the white tint under white title text is 1:1,
  // so each family must fail by name. A check that used one shared alpha passes three of these.
  for (const family of ['danger', 'warning', 'success', 'accent']) {
    expectFailure(
      () => run({ ...passing, [`color-${family}-dim`]: `rgba(var(--color-${family}-rgb), 1)` }),
      `dark ${family} callout title on its dim tint: 1.00:1 (need 4.5:1)`,
      `${family}'s own -dim alpha`,
    )
  }

  // --- the files, read as files -------------------------------------------------------------------
  // The defects that only exist in text: a declaration quoted in a comment ahead of the live one,
  // a commented-out one, and a light override in a syntax nothing here reads.
  const sheet = (body) => `:root:not(.dark) {\n${body}\n}`
  const fromFiles = (lightBody, tokensCss = `:root { ${Object.entries(passing).map(([k, v]) => `--${k}: ${v};`).join(' ')} }`) =>
    run(...Object.values(readThemePalettes({ 'tokens.css': tokensCss, 'light.css': sheet(lightBody), 'vp-bridge.css': ':root {}' })))
  expectFailure(
    () => fromFiles('  /* the forced-colours block keeps `--focus-ring: 2px solid Highlight` */\n  --focus-ring: 2px solid rgba(0, 0, 0, 0.02);'),
    'light focus ring on bg-primary: unparseable colour — --focus-ring is built from a translucent colour',
    'a live translucent ring behind a ring quoted in a comment',
  )
  if (fromFiles('  /* --color-text-primary: #000000; */') !== EXPECTED_PAIRS) {
    throw new Error('Contrast check self-test failed: a commented-out declaration was read as live')
  }
  expectFailure(
    () => fromFiles('', ':root { --color-bg-primary: #000000; }\n@media (forced-colors: active) { :root { --focus-ring: 2px solid Highlight; } }'),
    'dark focus ring on bg-primary: unparseable colour — --focus-ring is not declared',
    'a ring that exists only in the forced-colours block',
  )
  expectFailure(
    () => fromFiles('  --color-text-on-accent: rgb(0 168 139);'),
    '--color-text-on-accent is "rgb(0 168 139)", which this check cannot measure',
    'a light override in a syntax the reader does not take, read from the file',
  )

  console.log('Contrast check self-test passed')
}

const readTheme = (file) => readFileSync(resolve(THEME, file), 'utf8')

function main() {
  if (process.argv.includes(SELF_TEST_FLAG)) {
    runSelfTest()
    return
  }

  const sources = Object.fromEntries(THEME_FILES.map((file) => [file, readTheme(file)]))
  const measured = assertContrast({ tokens: readThemePalettes(sources) })
  console.log(`Contrast check passed for both themes: ${measured} pairs.`)
}

/* Only when run as a script: the test map imports THEME_FILES to audit what this check reads. */
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
