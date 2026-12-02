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
 *
 * THE LIGHT PALETTE IS THE SITE'S. The site carries a Light theme of its own, keyed on
 * `:root[data-theme='light']`, and tokens.css vendors it verbatim; VitePress never sets that
 * attribute, so light.css re-states it on `:root:not(.dark)`. That copy is held here, not by
 * `tokens:check`, because only this check runs in the fast loop and on CI: every custom property the
 * vendored Light rule declares must be declared in light.css with the same value, and light.css may
 * not re-value a site token the Light rule leaves alone — once for the resting rule, once for the
 * `@media (prefers-contrast: more)` rule and once for the `@media (forced-colors: active)` map, which
 * the site keys the same way. Without it a re-vendored Light palette would change nothing a reader
 * sees, and nothing would say so.
 *
 * The two conditional rules are compared by what wins, not by what they say. The three rules have
 * one specificity, so source order decides, and a conditional rule written above the resting one
 * says the right thing and loses. Each is therefore read the way the cascade reads the file: the
 * resting rule and every conditional rule that applies together, merged in source order.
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
export const parseDeclarations = (body, whence = 'css', { rejectImportant = false } = {}) => {
  const out = {}
  let depth = 0
  let quote = null
  let start = 0
  const take = (text) => {
    const colon = text.indexOf(':')
    if (colon === -1) return
    const name = text.slice(0, colon).trim()
    if (!name.startsWith('--')) return
    const value = text.slice(colon + 1).trim().replace(/\s+/g, ' ')
    if (rejectImportant && IMPORTANT_PRIORITY.test(value)) {
      throw new Error(`${whence}: ${name} is declared \`!important\`, a priority the cascade check does not model; a palette rule wins by specificity and order only`)
    }
    out[name.slice(2)] = value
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
      // The theme switch's track is a control boundary. VitePress draws it in --vp-input-border-color
      // on the page, the drawer's row and the flyout, so it is the surfaces' 3:1 and not the
      // decorative hairline's 1.2–1.3:1.
      check(`${themeName} switch track border (--vp-input-border-color) on ${s}`, token('vp-input-border-color'), bg, NON_TEXT)
    }

    // Accent-filled control: the ink must be readable at rest and on hover.
    const ink = color('text-on-accent')
    check(`${themeName} on-accent ink on accent`, ink, color('accent'), BODY)
    check(`${themeName} on-accent ink on accent-hover`, ink, color('accent-hover'), BODY)

    // The primary CTA: the site's own fill, hover and ink, as VitePress reads them for the brand
    // button — so a bridge that pointed one state back at the accent fill is caught both by alias
    // and by contrast.
    for (const [alias, expected] of [
      ['vp-button-brand-bg', 'var(--color-cta-bg)'],
      ['vp-button-brand-text', 'var(--color-cta-text)'],
      ['vp-button-brand-hover-bg', 'var(--color-cta-hover)'],
      ['vp-button-brand-hover-text', 'var(--color-cta-text)'],
      ['vp-button-brand-active-bg', 'var(--color-cta-bg)'],
      ['vp-button-brand-active-text', 'var(--color-cta-text)'],
    ]) {
      const actual = palette[alias]?.trim()
      if (actual !== expected) {
        failures.push(`${themeName} CTA alias --${alias} is ${JSON.stringify(actual)}, expected ${expected}`)
      }
    }
    for (const [state, text, bg] of [
      ['rest', 'vp-button-brand-text', 'vp-button-brand-bg'],
      ['hover', 'vp-button-brand-hover-text', 'vp-button-brand-hover-bg'],
      ['active', 'vp-button-brand-active-text', 'vp-button-brand-active-bg'],
    ]) {
      check(`${themeName} CTA ink (--${text}) on its ${state} fill (--${bg})`, token(text), token(bg), BODY)
    }

    // The switch's knob takes the control-boundary ring on a track that is the hairline colour; the
    // ring is what tells the knob from the track, so it needs 3:1 against that fill.
    check(`${themeName} switch knob ring (--color-border-control) on the track (--vp-input-switch-bg-color)`, color('border-control'), token('vp-input-switch-bg-color'), NON_TEXT)

    // Callout: the mono title sits on the family's -dim surface. The site writes it as a flat step of
    // its own (Variant C), measured as it is; a tint composed from the triplet is still read, at the
    // family's own alpha over the page, and must be composed from that family's triplet.
    const backdrop = color('bg-primary')
    for (const family of ['danger', 'warning', 'success', 'accent']) {
      const label = `${themeName} ${family} callout title on its dim tint`
      const title = family === 'accent' ? accentText : color(`${family}-text`)
      const flat = readColour(palette, `color-${family}-dim`)
      if (flat.hex) {
        check(label, title, flat, BODY)
        continue
      }
      const tint = readTint(palette, `color-${family}-dim`)
      if (!tint.error && tint.source !== `color-${family}-rgb`) {
        failures.push(`${label}: --color-${family}-dim is composed from --${tint.source}, not --color-${family}-rgb`)
        continue
      }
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
 * light.css against the site's Light palette
 * ---------------------------------------------------------------------------------------------- */

/** How the site selects its Light palette, in the block tokens.css vendors. */
const SITE_LIGHT_SELECTOR = ":root[data-theme='light']"
/** The conditional palette the site keys the same way, and that light.css must re-state. */
const CONTRAST_MORE = '@media (prefers-contrast: more)'
/** The forced-colours map: keyed `:root, :root[data-theme]` in the vendored block, which Light cannot be. */
const FORCED_COLORS = '@media (forced-colors: active)'
const SITE_FORCED_SELECTOR = ':root'
/**
 * Where the vendored region of tokens.css ends — the marker `tokens:check` and INV-7 locate it by.
 * Names declared below it are the docs' own, so light.css may give them a light value.
 */
const DEVIATION_MARKER = '/* ---------------------------------------------------------------------------'

/**
 * Every custom property the rules with `selector` declare inside the top-level `media` blocks of
 * `css`, merged in source order, or null when no such block holds such a rule.
 */
export const readConditionalDeclarations = (css, media, selector, whence) => {
  let found = false
  const out = {}
  for (const rule of topLevelRules(stripComments(css), whence)) {
    if (rule.selector.replace(/\s+/gu, ' ') !== media) continue
    for (const inner of topLevelRules(rule.body, `${whence} ${media}`)) {
      if (!inner.selector.split(',').map((part) => part.trim()).includes(selector)) continue
      found = true
      Object.assign(out, parseDeclarations(inner.body, `${whence} ${media} ${selector}`))
    }
  }
  return found ? out : null
}

/**
 * The value each custom property ends up with when `selector`'s resting rules and its rules inside
 * every media block in `medias` all apply: top-level rules merged in source order, last one wins, a
 * media block counted at its own position in the file. This is the cascade for rules of one
 * specificity, and it is what makes a conditional rule written above its resting rule visible.
 */
export const readEffectiveDeclarations = (css, medias, selector, whence) => {
  const out = {}
  const matches = (rule) => rule.selector.split(',').map((part) => part.trim()).includes(selector)
  for (const rule of topLevelRules(stripComments(css), whence)) {
    if (!rule.selector.startsWith('@')) {
      if (matches(rule)) Object.assign(out, parseDeclarations(rule.body, `${whence} ${selector}`))
    } else if (medias.includes(rule.selector.replace(/\s+/gu, ' '))) {
      for (const inner of topLevelRules(rule.body, `${whence} ${rule.selector}`)) {
        if (matches(inner)) Object.assign(out, parseDeclarations(inner.body, `${whence} ${rule.selector} ${selector}`))
      }
    }
  }
  return out
}

const pick = (declarations, names) => Object.fromEntries(names.filter((name) => name in declarations).map((name) => [name, declarations[name]]))

/**
 * Pure: how light.css's declarations for one condition differ from the site's for the same one.
 * `site` is what the vendored Light rule declares, `docs` what light.css declares, and `siteNames`
 * every name the vendored region declares at all. Returns one line per difference.
 */
export const lightMirrorDrift = ({ site, docs, siteNames, where }) => {
  const drift = []
  for (const [name, value] of Object.entries(site)) {
    if (!(name in docs)) drift.push(`${where}: --${name} is ${value} in the site's Light palette, and light.css does not declare it`)
    else if (docs[name] !== value) drift.push(`${where}: --${name} is ${docs[name]} in light.css and ${value} in the site's Light palette`)
  }
  for (const name of Object.keys(docs)) {
    if (!(name in site) && siteNames.has(name)) {
      drift.push(`${where}: light.css re-values the site token --${name}, which the site's Light palette leaves alone`)
    }
  }
  return drift
}

/**
 * The whole mirror rule, read from the theme files: the resting Light rule and the
 * `prefers-contrast` one. Returns how many names were compared, and throws naming every difference.
 */
export const assertLightMirror = (sources) => {
  const tokens = sources['tokens.css']
  const light = sources['light.css']
  const marker = tokens.indexOf(DEVIATION_MARKER)
  if (marker === -1) throw new Error('tokens.css lost its deviation marker, so the vendored Light palette cannot be told apart from the docs-only tokens')
  const vendored = tokens.slice(0, marker)

  const siteNames = new Set()
  for (const rule of topLevelRules(stripComments(vendored), 'tokens.css')) {
    const bodies = rule.selector.startsWith('@') ? topLevelRules(rule.body, 'tokens.css').map((r) => r.body) : [rule.body]
    for (const body of bodies) for (const name of Object.keys(parseDeclarations(body, 'tokens.css'))) siteNames.add(name)
  }

  const siteMore = readConditionalDeclarations(vendored, CONTRAST_MORE, SITE_LIGHT_SELECTOR, 'the vendored region of tokens.css')
  const docsMore = readConditionalDeclarations(light, CONTRAST_MORE, LIGHT_SELECTOR, 'light.css')
  const siteForced = readConditionalDeclarations(vendored, FORCED_COLORS, SITE_FORCED_SELECTOR, 'the vendored region of tokens.css')
  const docsForced = readConditionalDeclarations(light, FORCED_COLORS, LIGHT_SELECTOR, 'light.css')
  // What each condition ends up painting in light.css: the resting rule and every conditional rule that
  // applies together with it, in file order. Forced colours is read together with high contrast, which
  // the engines that force colours report alongside it.
  const effectiveMore = readEffectiveDeclarations(light, [CONTRAST_MORE], LIGHT_SELECTOR, 'light.css')
  const effectiveForced = readEffectiveDeclarations(light, [CONTRAST_MORE, FORCED_COLORS], LIGHT_SELECTOR, 'light.css')
  const effectiveSiteMore = readEffectiveDeclarations(vendored, [CONTRAST_MORE], SITE_LIGHT_SELECTOR, 'the vendored region of tokens.css')

  const conditions = [
    {
      where: 'at rest',
      site: readDeclarations(vendored, SITE_LIGHT_SELECTOR, 'the vendored region of tokens.css'),
      docs: readDeclarations(light, LIGHT_SELECTOR, 'light.css'),
    },
    {
      where: `under ${CONTRAST_MORE}`,
      site: siteMore && pick(effectiveSiteMore, Object.keys(siteMore)),
      docs: docsMore && pick(effectiveMore, Object.keys(docsMore)),
    },
    {
      where: `under ${FORCED_COLORS}`,
      site: siteForced,
      docs: docsForced && pick(effectiveForced, Object.keys(docsForced)),
    },
  ]

  const drift = []
  let compared = 0
  for (const { where, site, docs } of conditions) {
    if (site === null) { drift.push(`${where}: the vendored region of tokens.css has no rule for ${where.startsWith('under @media (forced') ? SITE_FORCED_SELECTOR : SITE_LIGHT_SELECTOR} here`); continue }
    if (docs === null) { drift.push(`${where}: light.css has no ${LIGHT_SELECTOR} rule here, so the site's Light values for this condition never reach the docs`); continue }
    compared += Object.keys(site).length
    drift.push(...lightMirrorDrift({ site, docs, siteNames, where }))
  }

  if (drift.length) {
    throw new Error(
      ["light.css has DRIFTED from the site's Light palette (vendored in tokens.css):", '']
        .concat(drift.map((d) => `  ${d}`))
        .concat('', 'Copy the site value across; a docs-only light value belongs on a docs-only name, declared below the deviation marker in tokens.css.')
        .join('\n'),
    )
  }
  return compared
}

/* ------------------------------------------------------------------------------------------------
 * The forced-colours map, read as the cascade reads it
 * ---------------------------------------------------------------------------------------------- */

/** A custom property's value ends in `!important`, which `parseDeclarations` leaves in the value. */
const IMPORTANT_PRIORITY = /!\s*important\s*$/iu

const ATTRIBUTE_PATTERN = String.raw`\[\s*([\w-]+)\s*(?:=\s*(?:'([^']*)'|"([^"]*)"|([\w-]+))\s*)?\]`
/** One piece after `:root`: `:not(.c)` (groups 1) or `:not([a=v])` (2-5), then `.c` (6), then `[a=v]` (7-10). */
const ROOT_SELECTOR_PIECE = new RegExp(String.raw`^(?::not\(\s*(?:\.([\w-]+)|${ATTRIBUTE_PATTERN})\s*\)|\.([\w-]+)|${ATTRIBUTE_PATTERN})`, 'u')

/**
 * What a `:root…` selector needs of the document element, and what it weighs. Only the shapes the
 * theme files use are read — `:root`, `[attr]`, `[attr='v']`, `.class`, and `:not()` of one of those —
 * and anything else throws, so a selector this check cannot weigh is never silently skipped. Each
 * of those pieces is one class-level step of specificity, `:not()` being the weight of its argument.
 */
export const parseRootSelector = (part) => {
  if (!part.startsWith(':root')) return null
  const need = { attrs: [], classes: [], notAttrs: [], notClasses: [] }
  let weight = 1
  let rest = part.slice(':root'.length)
  while (rest.length) {
    const m = ROOT_SELECTOR_PIECE.exec(rest)
    if (!m) throw new Error(`the selector "${part}" has a part this check cannot weigh: "${rest}"`)
    weight += 1
    if (m[0].startsWith(':not')) {
      if (m[1] !== undefined) need.notClasses.push(m[1])
      else need.notAttrs.push({ name: m[2], value: m[3] ?? m[4] ?? m[5] ?? null })
    } else if (m[6] !== undefined) need.classes.push(m[6])
    else need.attrs.push({ name: m[7], value: m[8] ?? m[9] ?? m[10] ?? null })
    rest = rest.slice(m[0].length)
  }
  return { need, weight }
}

/** Whether the document element in `state` — `{ classes, attrs }` — satisfies a parsed `:root…` selector. */
const rootMatches = ({ need }, state) => {
  const has = (name, value) => name in state.attrs && (value === null || state.attrs[name] === value)
  return need.classes.every((c) => state.classes.includes(c))
    && need.attrs.every((a) => has(a.name, a.value))
    && need.notClasses.every((c) => !state.classes.includes(c))
    && need.notAttrs.every((a) => !has(a.name, a.value))
}

/**
 * The rules that style the document element under `medias`, in cascade order: file order across `files`
 * (`[{ name, css }]`, in the order the page loads them), a media block counted at its own position.
 * Each entry is `{ selector, weight, decls, forced, file }`, one per matching selector part.
 */
const collectRootRules = (files, medias, state) => {
  const entries = []
  const add = (rule, forced, whence, file) => {
    // Specificity and source order are all this reader models. Check `!important` before collapsing
    // duplicate declarations so an earlier `!important` cannot hide behind a later normal line.
    const decls = parseDeclarations(rule.body, `${whence} ${rule.selector}`, { rejectImportant: true })
    for (const part of rule.selector.split(',').map((p) => p.trim())) {
      const parsed = parseRootSelector(part)
      if (parsed && rootMatches(parsed, state)) entries.push({ selector: part, weight: parsed.weight, decls, forced, file })
    }
  }
  for (const { name, css } of files) {
    for (const rule of topLevelRules(stripComments(css), name)) {
      if (!rule.selector.startsWith('@')) { add(rule, false, name, name); continue }
      const media = rule.selector.replace(/\s+/gu, ' ')
      if (!medias.includes(media)) continue
      for (const inner of topLevelRules(rule.body, `${name} ${media}`)) {
        if (!inner.selector.startsWith('@')) add(inner, media === FORCED_COLORS, `${name} ${media}`, name)
      }
    }
  }
  return entries
}

/**
 * Pure: for each state, every custom property the forced-colours map sets for that document element
 * must resolve to the map's value — the winning rule, by specificity and then source order, has to be
 * a rule of the forced-colours block. A map keyed at a lower specificity than the resting palette
 * beneath it says the right values and loses to it, in the engines that match the media query and
 * adjust no author colour. Returns how many property/state pairs held; throws naming every one that
 * did not, and a state the map does not reach at all.
 */
export const assertForcedColoursCascade = ({ files, states, label, requiredTokens = [] }) => {
  const failures = []
  let held = 0
  for (const state of states) {
    for (const medias of [[FORCED_COLORS], [CONTRAST_MORE, FORCED_COLORS]]) {
      const entries = collectRootRules(files, medias, state)
      const mapped = new Set(entries.filter((e) => e.forced).flatMap((e) => Object.keys(e.decls)))
      if (mapped.size === 0) { failures.push(`${label} with ${state.name}: no forced-colours rule reaches this document element`); break }
      const where = medias.length === 1 ? FORCED_COLORS : `${CONTRAST_MORE} and ${FORCED_COLORS}`
      for (const token of requiredTokens) {
        if (!mapped.has(token)) failures.push(`${label} with ${state.name}, under ${where}: --${token} is missing from the forced-colours map`)
      }
      // The canonical map is the first forced-colours rule that sets a token, in load order: the vendored
      // tokens, where the system-colour pairs are decided. A later forced rule, in this file or another,
      // may mirror it and may never rewrite it — the map is theme-independent by construction.
      const winnerOf = (name) => {
        let winner = null
        entries.forEach((entry, order) => {
          if (!(name in entry.decls)) return
          if (winner === null || entry.weight > winner.entry.weight || (entry.weight === winner.entry.weight && order > winner.order)) winner = { entry, order }
        })
        return winner
      }
      for (const name of mapped) {
        const winner = winnerOf(name)
        if (winner.entry.forced) {
          const canonical = entries.find((entry) => entry.forced && name in entry.decls)
          if (canonical.decls[name] === winner.entry.decls[name]) { held += 1; continue }
          failures.push(`${label} with ${state.name}, under ${where}: --${name} is ${winner.entry.decls[name]} from \`${winner.entry.selector}\` in ${winner.entry.file}, not the canonical forced-colours value ${canonical.decls[name]} from ${canonical.file}`)
          continue
        }
        failures.push(`${label} with ${state.name}, under ${where}: --${name} resolves to ${winner.entry.decls[name]} from \`${winner.entry.selector}\` (weight ${winner.entry.weight}), not to the forced-colours map`)
      }
    }
  }
  if (failures.length) {
    const unique = [...new Set(failures)]
    const shown = unique.slice(0, FORCED_FAILURES_SHOWN).map((f) => `  ${f}`)
    if (unique.length > shown.length) shown.push(`  …and ${unique.length - shown.length} more`)
    throw new Error(
      ['The forced-colours map does not win the cascade:', '']
        .concat(shown)
        .concat('', 'Key the map at the resting palette\'s own specificity and write it after the resting rule: the engines that force colours without adjusting author ones (WebKit) otherwise keep the palette.')
        .join('\n'),
    )
  }
  return held
}

/**
 * The system keyword each role must take under forced colours, in the order they are tried. Written
 * out here rather than read from tokens.css, which would ratify whatever it holds: surfaces and ink
 * painted on a fill are `Canvas`, ink and rules are `CanvasText`, the two quiet roles are `GrayText`,
 * and the focus ring is `Highlight`. A token the rules do not name has no pinned role and fails, so
 * a new name is classified here before it ships.
 */
export const FORCED_KEYWORD_ROLES = [
  { keyword: 'GrayText', names: /^color-(?:text-muted|text-disabled|border-disabled)$/u },
  { keyword: 'Highlight', names: /^color-focus-ring$/u },
  { keyword: '2px solid Highlight', names: /^focus-ring$/u },
  { keyword: 'Canvas', names: /^color-(?:bg-.+|terminal-bg|cta-text|text-on-.+|.+-dim|.+-tint-hover|copied-bg|seg-.+|overlay-scrim)$/u },
  {
    keyword: 'CanvasText',
    names: /^color-(?:text-(?:primary|secondary)|terminal-text|cta-(?:bg|hover)|accent(?:-hover|-text|-text-hover|-border)?|(?:danger|warning|success)(?:-hover|-text|-text-hover|-border)?|copied-border|border(?:-hover|-control)?)$/u,
  },
]

/** The keyword the role of custom property `name` pins, or null for a name no role claims. */
export const forcedKeywordFor = (name) => FORCED_KEYWORD_ROLES.find((role) => role.names.test(name))?.keyword ?? null

/**
 * Pure: every custom property any forced-colours rule sets — the vendored map and every later mirror of
 * it, in the three docs states — must be a token with a pinned role, set to that role's keyword.
 * Returns how many declarations held; throws naming each one that did not.
 */
export const assertForcedKeywords = (sources) => {
  const files = THEME_FILES.map((name) => ({ name, css: sources[name] }))
  const seen = new Map()
  for (const state of DOCS_STATES) {
    for (const entry of collectRootRules(files, [FORCED_COLORS], state).filter((e) => e.forced)) {
      for (const [name, value] of Object.entries(entry.decls)) seen.set(`${entry.file} ${entry.selector} --${name}`, { name, value })
    }
  }
  const failures = []
  for (const [where, { name, value }] of seen) {
    const keyword = forcedKeywordFor(name)
    if (keyword === null) failures.push(`${where} is set under forced colours, but no role pins a system keyword for it`)
    else if (value !== keyword) failures.push(`${where} is ${value}, not ${keyword}`)
  }
  if (failures.length) {
    const shown = failures.slice(0, FORCED_FAILURES_SHOWN).map((f) => `  ${f}`)
    if (failures.length > shown.length) shown.push(`  …and ${failures.length - shown.length} more`)
    throw new Error(['The forced-colours map names the wrong system colour:', ''].concat(shown).join('\n'))
  }
  return seen.size
}

/** A map that loses loses on every token it sets; the first few name the cause, the rest repeat it. */
const FORCED_FAILURES_SHOWN = 8
const SITE_STATES = [
  { name: 'no data-theme', classes: [], attrs: {} },
  { name: 'data-theme="dark"', classes: [], attrs: { 'data-theme': 'dark' } },
  { name: 'data-theme="light"', classes: [], attrs: { 'data-theme': 'light' } },
]
const DOCS_STATES = [
  { name: 'class="dark"', classes: ['dark'], attrs: {} },
  { name: 'no .dark class (Light)', classes: [], attrs: {} },
  { name: 'data-theme="light" and no .dark class', classes: [], attrs: { 'data-theme': 'light' } },
]

/** The core tokens every forced-colours map must carry, so deleting one from both maps fails. */
const REQUIRED_FORCED_TOKENS = [
  'color-bg-primary',
  'color-bg-secondary',
  'color-bg-card',
  'color-bg-card-hover',
  'color-text-primary',
  'color-text-secondary',
  'color-text-muted',
  'color-border',
  'color-border-hover',
  'color-border-control',
  'color-focus-ring',
  'focus-ring',
  'color-overlay-scrim',
]

/**
 * The site's palette as vendored into tokens.css: its Light rule is keyed `:root[data-theme='light']`
 * at a higher specificity than a bare `:root`, so the map there has to be keyed `:root[data-theme]`
 * as well, or Light with forced colours keeps the paper palette.
 */
export const assertSiteForcedCascade = (sources, { requiredTokens = REQUIRED_FORCED_TOKENS } = {}) => {
  const tokens = sources['tokens.css']
  const marker = tokens.indexOf(DEVIATION_MARKER)
  if (marker === -1) throw new Error('tokens.css lost its deviation marker, so the vendored region cannot be told apart from the docs-only rules')
  return assertForcedColoursCascade({
    files: [{ name: 'the vendored region of tokens.css', css: tokens.slice(0, marker) }],
    states: SITE_STATES,
    label: "the site's palette",
    requiredTokens,
  })
}

/** The docs as the page loads them — tokens.css, light.css, vp-bridge.css — where VitePress keys Light by the absence of `.dark`. */
export const assertDocsForcedCascade = (sources, { requiredTokens = REQUIRED_FORCED_TOKENS } = {}) => assertForcedColoursCascade({
  files: THEME_FILES.map((name) => ({ name, css: sources[name] })),
  states: DOCS_STATES,
  label: "the docs' palette",
  requiredTokens,
})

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
const EXPECTED_PAIRS = 2 * (4 * 10 + 2 + 3 + 1 + 4 + 1 + 1)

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
    'color-cta-bg': '#ffffff',
    'color-cta-hover': '#ffffff',
    'color-cta-text': '#000000',
    'color-border-control': '#ffffff',
    'vp-input-border-color': 'var(--color-border-control)',
    'vp-input-switch-bg-color': '#000000',
    'vp-button-brand-bg': 'var(--color-cta-bg)',
    'vp-button-brand-text': 'var(--color-cta-text)',
    'vp-button-brand-hover-bg': 'var(--color-cta-hover)',
    'vp-button-brand-hover-text': 'var(--color-cta-text)',
    'vp-button-brand-active-bg': 'var(--color-cta-bg)',
    'vp-button-brand-active-text': 'var(--color-cta-text)',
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
    // The CTA states, each as VitePress reads it for the brand button.
    [{ dark: { 'color-cta-bg': '#010101' } }, 'dark CTA ink (--vp-button-brand-text) on its rest fill (--vp-button-brand-bg): 1.01:1', 'a CTA fill that swallows its ink'],
    [{ light: { 'color-cta-hover': '#010101' } }, 'light CTA ink (--vp-button-brand-hover-text) on its hover fill (--vp-button-brand-hover-bg): 1.01:1', 'a CTA hover fill that swallows its ink'],
    [{ dark: { 'vp-button-brand-bg': 'var(--color-accent)' } }, 'dark CTA alias --vp-button-brand-bg is "var(--color-accent)", expected var(--color-cta-bg)', 'a brand CTA fill pointed back at the accent palette'],
    [{ dark: { 'vp-button-brand-active-bg': 'var(--color-accent-text)', 'color-accent-text': '#010101' } }, 'dark CTA ink (--vp-button-brand-active-text) on its active fill (--vp-button-brand-active-bg): 1.01:1', 'a CTA pressed state pointed back at another fill'],
    // The switch: the track border at 3:1 on every surface, and the knob's ring against the track.
    [{ dark: { 'vp-input-border-color': 'var(--color-border)', 'color-border': '#0a0a0a' } }, 'dark switch track border (--vp-input-border-color) on bg-primary: 1.0', 'a switch border left on the decorative hairline'],
    [{ dark: { 'vp-input-switch-bg-color': '#fefefe' } }, 'dark switch knob ring (--color-border-control) on the track (--vp-input-switch-bg-color): 1.0', 'a knob ring that melts into its track'],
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
    // The site's own form since Variant C: each family's -dim a flat step, not a tint.
    ['flat -dim steps', Object.fromEntries(['danger', 'warning', 'success', 'accent'].map((f) => [`color-${f}-dim`, '#000000']))],
    ['a flat -dim step behind an alias', { 'color-flat-step': '#000000', 'color-accent-dim': 'var(--color-flat-step)' }],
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
    // A flat step is measured as itself, not as the page under it: white on #f0f0f0 is 1.14:1,
    // and the same title on the black page would pass.
    expectFailure(
      () => run({ ...passing, [`color-${family}-dim`]: '#f0f0f0' }),
      `dark ${family} callout title on its dim tint: 1.14:1 (need 4.5:1) — #ffffff on #f0f0f0`,
      `${family}'s flat -dim step`,
    )
  }

  // --- light.css against the site's Light palette --------------------------------------------------
  const siteNames = new Set(['color-a', 'color-b', 'color-c'])
  const mirror = (site, docs) => lightMirrorDrift({ site, docs, siteNames, where: 'at rest' })
  if (mirror({ 'color-a': '#ffffff' }, { 'color-a': '#ffffff', 'docs-only': '1px' }).length !== 0) {
    throw new Error('Contrast check self-test failed: a faithful light.css with a docs-only name reported drift')
  }
  for (const [docs, fragment, description] of [
    [{}, "--color-a is #ffffff in the site's Light palette, and light.css does not declare it", 'a Light value light.css left out'],
    [{ 'color-a': '#fefefe' }, "--color-a is #fefefe in light.css and #ffffff in the site's Light palette", 'a Light value hand-tuned in light.css'],
    [{ 'color-a': '#ffffff', 'color-b': '#000000' }, "re-values the site token --color-b, which the site's Light palette leaves alone", 'a site token the Light palette does not move'],
  ]) {
    const drift = mirror({ 'color-a': '#ffffff' }, docs)
    if (drift.length !== 1 || !drift[0].includes(fragment)) {
      throw new Error(`Contrast check self-test failed: ${description} reported ${JSON.stringify(drift)}`)
    }
  }

  // The same rule read from files: the vendored region ends at the marker, comments are not live,
  // and the prefers-contrast rule is held as well as the resting one.
  const siteRegion = [
    ':root { --color-a: #000000; --color-b: #111111; }',
    ":root[data-theme='light'] { color-scheme: light; --color-a: #ffffff; }",
    "/* :root[data-theme='light'] { --color-a: #123456; } */",
    "@media (prefers-contrast: more) { :root { --color-b: #222222; } :root[data-theme='light'] { --color-b: #dddddd; } }",
    '@media (forced-colors: active) { :root, :root[data-theme] { --color-a: Canvas; } }',
  ].join('\n')
  const tokensFixture = `${siteRegion}\n${DEVIATION_MARKER}\n * docs-only\n */\n:root { --docs-only: 1px; }\n`
  const lightFixture = (rest, more, forced = '--color-a: Canvas;') =>
    `:root:not(.dark) { ${rest} }\n${more === null ? '' : `@media (prefers-contrast: more) { :root:not(.dark) { ${more} } }`}\n${forced === null ? '' : `@media (forced-colors: active) { :root:not(.dark) { ${forced} } }`}`
  const faithful = lightFixture('--color-a: #ffffff; --docs-only: 2px;', '--color-b: #dddddd;')
  const compared = assertLightMirror({ 'tokens.css': tokensFixture, 'light.css': faithful })
  if (compared !== 3) throw new Error(`Contrast check self-test failed: a faithful light.css compared ${compared} declarations, not 3`)
  for (const [files, fragment, description] of [
    [{ 'light.css': lightFixture('--color-a: #ffffff;', null) }, 'under @media (prefers-contrast: more): light.css has no :root:not(.dark) rule here', 'a light.css without the high-contrast rule'],
    [{ 'light.css': lightFixture('--color-a: #ffffff;', '--color-b: #cccccc;') }, '--color-b is #cccccc in light.css and #dddddd', 'a high-contrast value that drifted'],
    [{ 'light.css': lightFixture('--color-a: #ffffff; --color-b: #eeeeee;', '--color-b: #dddddd;') }, 'at rest: light.css re-values the site token --color-b', 'a resting re-value of a token only the high-contrast rule moves'],
    [{ 'light.css': lightFixture('--color-a: #ffffff;', '--color-b: #dddddd;', null) }, 'under @media (forced-colors: active): light.css has no :root:not(.dark) rule here', 'a light.css without the forced-colours map'],
    [{ 'light.css': lightFixture('--color-a: #ffffff;', '--color-b: #dddddd;', '--color-a: CanvasText;') }, '--color-a is CanvasText in light.css and Canvas', 'a forced-colours value that drifted'],
    [{ 'tokens.css': tokensFixture.replace(":root[data-theme='light'] { color-scheme", ':root.light { color-scheme') }, ":root[data-theme='light'] not found in the vendored region of tokens.css", 'a vendored copy without the Light rule'],
    [{ 'tokens.css': siteRegion }, 'tokens.css lost its deviation marker', 'a tokens.css with no deviation marker'],
  ]) {
    expectFailure(
      () => assertLightMirror({ 'tokens.css': tokensFixture, 'light.css': faithful, ...files }),
      fragment,
      description,
    )
  }

  // The cascade, not the text: the three Light rules share one specificity, so a conditional rule
  // written above the resting rule (or the forced-colours map above a high-contrast rule it must
  // follow) says the right values and loses to the rule below it. Each of them is a reorder, and the
  // site's own file order is the reference.
  const orderedTokens = [
    ':root { --color-a: #000000; --color-b: #111111; }',
    ":root[data-theme='light'] { --color-a: #ffffff; --color-b: #eeeeee; }",
    "@media (prefers-contrast: more) { :root[data-theme='light'] { --color-b: #dddddd; } }",
    '@media (forced-colors: active) { :root, :root[data-theme] { --color-a: Canvas; --color-b: Canvas; } }',
    DEVIATION_MARKER,
    ' * docs-only',
    ' */',
  ].join('\n')
  const resting = ':root:not(.dark) { --color-a: #ffffff; --color-b: #eeeeee; }'
  const more = '@media (prefers-contrast: more) { :root:not(.dark) { --color-b: #dddddd; } }'
  const forced = '@media (forced-colors: active) { :root:not(.dark) { --color-a: Canvas; --color-b: Canvas; } }'
  const ordered = (...rules) => assertLightMirror({ 'tokens.css': orderedTokens, 'light.css': rules.join('\n') })
  const orderedCompared = ordered(resting, more, forced)
  if (orderedCompared !== 5) throw new Error(`Contrast check self-test failed: light.css in the site's order compared ${orderedCompared} declarations, not 5`)
  expectFailure(() => ordered(more, resting, forced), '--color-b is #eeeeee in light.css and #dddddd', 'a high-contrast rule written above the resting rule')
  expectFailure(() => ordered(resting, forced, more), '--color-b is #dddddd in light.css and Canvas', 'a high-contrast rule written below the forced-colours map')
  expectFailure(() => ordered(forced, resting, more), '--color-a is #ffffff in light.css and Canvas', 'a forced-colours map written above the resting rule')

  // --- the forced-colours map against the palette beneath it -------------------------------------
  // Same text, different cascade: the map's values are right whenever the mirror above passes, and it
  // still loses if its selector weighs less than the resting rule it must replace, or sits above it.
  const siteForcedFixture = (forcedSelector, { forcedFirst = false } = {}) => {
    const resting = [':root { --a: #000000; }', ":root[data-theme='light'] { --a: #ffffff; }"]
    const map = `@media (forced-colors: active) { ${forcedSelector} { --a: Canvas; } }`
    return (forcedFirst ? [map, ...resting] : [...resting, map]).join('\n')
  }
  const siteCascade = (css, opts = { requiredTokens: [] }) => assertSiteForcedCascade({ 'tokens.css': `${css}\n${DEVIATION_MARKER}\n * docs-only\n */\n` }, opts)
  if (siteCascade(siteForcedFixture(':root, :root[data-theme]')) !== 6) {
    throw new Error('Contrast check self-test failed: a faithful forced-colours map did not hold in all three site states, in both conditions')
  }
  expectFailure(
    () => siteCascade(siteForcedFixture(':root')),
    '--a resolves to #ffffff from `:root[data-theme=\'light\']`',
    'a forced-colours map keyed at the bare :root, which Light outweighs',
  )
  expectFailure(
    () => siteCascade(siteForcedFixture(':root, :root[data-theme]', { forcedFirst: true })),
    "the site's palette with data-theme=\"light\", under @media (forced-colors: active): --a resolves to #ffffff",
    'a forced-colours map written above the Light rule it must follow',
  )
  expectFailure(
    () => siteCascade(siteForcedFixture(':root.never-set')),
    'no forced-colours rule reaches this document element',
    'a forced-colours map no state of the document element reaches',
  )
  expectFailure(
    () => siteCascade(siteForcedFixture(':root:lang(ru)')),
    'has a part this check cannot weigh: ":lang(ru)"',
    'a selector this check cannot weigh',
  )

  // A forced rule that wins the cascade can still paint the wrong system colour: a later override that
  // sets a token to `Canvas` where the canonical map says `CanvasText` puts Canvas text on Canvas.
  const canonicalMap = ':root, :root[data-theme] { --t: #000000; }\n@media (forced-colors: active) { :root, :root[data-theme] { --t: CanvasText; } }'
  const overridden = (value) => `${canonicalMap}\n@media (forced-colors: active) { :root[data-theme='light'] { --t: ${value}; } }`
  if (siteCascade(overridden('CanvasText')) !== 6) throw new Error('Contrast check self-test failed: a forced-colours override that repeats the canonical value did not hold')
  expectFailure(
    () => siteCascade(overridden('Canvas')),
    'is Canvas from `:root[data-theme=\'light\']` in the vendored region of tokens.css, not the canonical forced-colours value CanvasText',
    'a forced-colours override that paints Canvas where the canonical map paints CanvasText',
  )

  const docsTokens = `${siteForcedFixture(':root, :root[data-theme]')}\n${DEVIATION_MARKER}\n * docs-only\n */\n`
  const docsLight = ':root:not(.dark) { --a: #ffffff; }\n@media (forced-colors: active) { :root:not(.dark) { --a: Canvas; } }'
  const docsCascade = (files, opts = { requiredTokens: [] }) => assertDocsForcedCascade({ 'tokens.css': docsTokens, 'light.css': docsLight, 'vp-bridge.css': ':root { --b: 1px; }', ...files }, opts)
  if (docsCascade({}) !== 6) throw new Error('Contrast check self-test failed: a faithful light.css did not hold the forced-colours map in the three docs states')
  expectFailure(
    () => docsCascade({ 'light.css': ':root:not(.dark) { --a: #ffffff; }' }),
    "the docs' palette with no .dark class (Light)",
    'a light.css without its own forced-colours map, where the vendored one is a lone :root',
  )
  expectFailure(
    () => docsCascade({ 'light.css': ':root:not(.dark) { --a: #ffffff; }\n@media (forced-colors: active) { :root { --a: Canvas; } }' }),
    '--a resolves to #ffffff from `:root:not(.dark)`',
    'a light.css forced-colours map keyed at the bare :root',
  )
  expectFailure(
    () => docsCascade({ 'vp-bridge.css': ':root { --a: #123456; }' }),
    "the docs' palette with class=\"dark\", under @media (forced-colors: active): --a resolves to #123456 from `:root`",
    'a later sheet re-declaring a mapped token at the same specificity',
  )

  // `!important` outranks specificity and order, the only two things the cascade reader weighs, so a
  // palette rule carrying one fails closed wherever it sits: in the forced map, or in the resting rule
  // that would then beat it.
  expectFailure(
    () => docsCascade({ 'light.css': ':root:not(.dark) { --a: #ffffff; }\n@media (forced-colors: active) { :root:not(.dark) { --a: Canvas !important; } }' }),
    'light.css @media (forced-colors: active) :root:not(.dark): --a is declared `!important`',
    'an !important declaration inside the forced-colours map',
  )
  expectFailure(
    () => docsCascade({ 'light.css': ':root:not(.dark) { --a: #ffffff !important; }\n@media (forced-colors: active) { :root:not(.dark) { --a: Canvas; } }' }),
    'light.css :root:not(.dark): --a is declared `!important`',
    'a resting !important palette rule that would beat the forced-colours map',
  )
  // An earlier `!important` inside the same block beats a later normal declaration in the browser, so
  // checking priority before collapsing duplicates must catch it too.
  expectFailure(
    () => docsCascade({ 'light.css': ':root:not(.dark) { --a: #ffffff; }\n@media (forced-colors: active) { :root:not(.dark) { --a: Canvas !important; --a: CanvasText; } }' }),
    'light.css @media (forced-colors: active) :root:not(.dark): --a is declared `!important`',
    'an earlier !important shadowed by a later normal declaration in the same block',
  )
  expectFailure(
    () => docsCascade({}, { requiredTokens: ['color-text-primary'] }),
    '--color-text-primary is missing from the forced-colours map',
    'a required forced-colours token deleted from both maps',
  )

  // --- the system keyword each role is pinned to ---------------------------------------------------
  const forcedSources = (tokensMap, lightMap = tokensMap) => ({
    'tokens.css': `@media (forced-colors: active) { :root, :root[data-theme] { ${tokensMap} } }\n${DEVIATION_MARKER}\n * docs-only\n */\n`,
    'light.css': `@media (forced-colors: active) { :root:not(.dark) { ${lightMap} } }`,
    'vp-bridge.css': ':root {}',
  })
  const faithfulMap = '--color-bg-primary: Canvas; --color-text-primary: CanvasText; --color-text-muted: GrayText; --color-focus-ring: Highlight; --focus-ring: 2px solid Highlight;'
  if (assertForcedKeywords(forcedSources(faithfulMap)) !== 15) throw new Error('Contrast check self-test failed: a faithful forced-colours map did not hold every pinned keyword')
  expectFailure(
    () => assertForcedKeywords(forcedSources(faithfulMap.replace('--color-text-primary: CanvasText', '--color-text-primary: Canvas'))),
    'tokens.css :root --color-text-primary is Canvas, not CanvasText',
    'text painted Canvas on a Canvas surface, which the vendored map and the cascade check both accept',
  )
  expectFailure(
    () => assertForcedKeywords(forcedSources(faithfulMap, faithfulMap.replace('--color-text-muted: GrayText', '--color-text-muted: CanvasText'))),
    'light.css :root:not(.dark) --color-text-muted is CanvasText, not GrayText',
    'a Light mirror that drifted from the pinned role as well as from the vendored value',
  )
  expectFailure(
    () => assertForcedKeywords(forcedSources(`${faithfulMap} --color-brand-new: Canvas;`)),
    '--color-brand-new is set under forced colours, but no role pins a system keyword for it',
    'a token no role claims',
  )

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
  const mirrored = assertLightMirror(sources)
  console.log(`light.css matches the site's Light palette: ${mirrored} declarations, at rest, under prefers-contrast and under forced-colors.`)
  const forcedSite = assertSiteForcedCascade(sources)
  const forcedDocs = assertDocsForcedCascade(sources)
  const pinned = assertForcedKeywords(sources)
  console.log(`Every forced-colours declaration takes its role's system keyword: ${pinned} declarations.`)
  console.log(`The forced-colours map wins the cascade in every state: ${forcedSite} site and ${forcedDocs} docs property/state pairs.`)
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
