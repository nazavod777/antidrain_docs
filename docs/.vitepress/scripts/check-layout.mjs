/**
 * Layout, accessibility and console health of the built site.
 *
 * The other checks read source files; this one drives a real browser over
 * `dist/`, because the defects it catches are invisible in the source. Every
 * one of these actually shipped and was found by hand: 6px of horizontal
 * scroll from a table at 390px, 32px touch targets in the mobile drawer, a
 * brand mark that vanished in the light theme, and a sidebar that axe flagged
 * as nested-interactive.
 *
 * Serves `dist/` with GitHub Pages' resolution order — `<path>`, then
 * `<path>.html`, then `<path>/index.html` — because `vitepress preview`
 * resolves extensionless URLs differently and would test the wrong thing. See
 * DEPLOY.md.
 *
 * COVERAGE. The gate renders every page URL `pages.ts` produces, at one of two
 * depths. The ten layout types in GATE_PAGES get FULL_DEPTH — six widths in
 * dark, the two extremes in light. Every other URL gets SWEEP_DEPTH, a subset
 * that keeps both themes at both extremes and drops only the three middle dark
 * widths. The sweep is derived from `pages.ts`, so a page added there is
 * rendered without anyone remembering to list it.
 *
 * RENDERS AND LOADS. The unit of coverage is a RENDER: one page, in one theme, at one
 * width. The plan lists every render, and the run refuses to start or to pass unless the
 * renders that completed are exactly the renders planned. A LOAD is a real navigation, and
 * it is cheaper to share: the widths of one page in one theme run as one session on one
 * browser context and one page, stepped through with `setViewportSize`, and the page is
 * loaded again only when a measurement changed it — the touch-target pass opens the mobile
 * drawer, and a page left like that is no longer the page the next width should see. So
 * the widths that open nothing run first and the ones that open the drawer last; the order
 * is a performance hint, and what decides a reload is whether the drawer was actually
 * opened. A reused page is the same page: every element's box, display and visibility,
 * the sideways scroll and the touch targets were compared against a cold load at the same
 * width on every page in both themes, and only a transient `no-transition` class differed.
 * The passes that press keys, open the search dialog or emulate another medium each load
 * their own page.
 *
 * CONCURRENCY. Each session is one task with its own browser context, page, emulation and
 * error collectors, and a bounded pool runs several at once over one shared, read-only
 * static server. Nothing a session measures can leak into another, and findings are kept
 * per render and printed in plan order — page, then theme, then width — so the output
 * does not depend on which session happened to finish first.
 *
 * TARGETED RUNS. `--page` and `--changed` narrow the run to the pages a change
 * could have touched; `--all`, or no flag at all, is the gate. The rule that
 * makes this safe is one-directional: **a targeted run narrows the set of
 * PAGES and never the set of checks per page.** Every targeted page gets full
 * depth, even one the gate only sweeps. The one thing structurally outside a
 * targeted run is the fixed extra passes — reduced motion, forced colours, the
 * open search dialog and the header's focus rings by keyboard — and the run
 * says so in its own success line. A targeted run is not the gate.
 */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join, resolve, dirname, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ALL_PAGE_URLS, urlForPath } from '../pages.ts'
import { PLACES, PLACE_PATHS, SOCIAL_URLS, placeUrl } from '../chromeLabels.ts'
// The browser choice, and the refusal that goes with it, live in the card renderer — see the long
// note on `launchCandidates` there for why this gate imports a generator rather than keeping a
// second copy of the same decision. Importing it runs nothing: playwright is loaded inside its
// `main()`, and that `main()` is guarded.
import { launchCandidates } from './shoot-og-image.mjs'

const SELF_TEST_FLAG = '--self-test'
const PAGE_FLAG = '--page'
const CHANGED_FLAG = '--changed'
const ALL_FLAG = '--all'
const CONCURRENCY_FLAG = '--concurrency'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = resolve(HERE, '../dist')
const REPO_ROOT = resolve(HERE, '../../..')

/** Resolved through node, not a hand-built path, so a hoist cannot break it. */
const findAxe = () => {
  try {
    return createRequire(import.meta.url).resolve('axe-core/axe.min.js')
  } catch {
    return null
  }
}

/**
 * Page types that exercise different layout paths, rendered at full depth.
 *
 * Ten URLs, not ten pages: each one is here because it renders a combination
 * nothing else does. Every other URL the site serves is swept at SWEEP_DEPTH
 * rather than left unrendered. Every URL is checked against pages.ts on start,
 * because a typo here used to mean a silent 404 that still passed.
 */
const GATE_PAGES = [
  { url: '/', label: 'root landing (no sidebar, no search)' },
  { url: '/ru/', label: 'RU locale index' },
  { url: '/en/', label: 'EN locale index' },
  { url: '/ru/service-fees/', label: 'RU table + callouts' },
  { url: '/ru/troubleshooting/', label: 'RU widest table' },
  { url: '/en/rescue-actions/', label: 'EN table + callouts' },
  // The only pages carrying screenshots — a wide image is the most likely
  // source of horizontal scroll, so both languages are checked.
  { url: '/ru/quick-start/', label: 'RU screenshots' },
  { url: '/en/quick-start/', label: 'EN screenshots' },
  { url: '/ru/rescue-actions/', label: 'RU screenshot + table' },
  { url: '/ru/donor-wallet/', label: 'RU screenshot in a section' },
]

const SWEPT_LABEL = 'swept page'

/** Dark is the default; both themes are mandatory. Order is the order findings print in. */
const THEMES = ['dark', 'light']
/** From AGENTS.md: the site scale plus the two VitePress breakpoints. */
const WIDTHS = [390, 480, 768, 1024, 1280, 1440]
/** axe is slow, so it runs at the extremes rather than every width — in every theme rendered. */
const AXE_WIDTHS = new Set([390, 1440])
/** Below this VitePress turns the sidebar into a drawer — a touch context. */
const DRAWER_BELOW = 960
/** Below this the header shows the hamburger, and the touch-target pass opens the drawer with it. */
const HAMBURGER_BELOW = 768
const MIN_TOUCH_TARGET = 44
/** Tall enough for the tallest header and drawer; every pass emulates the same height. */
const VIEWPORT_HEIGHT = 900

/**
 * The layout types: every width in dark, the extremes in light, because layout does not vary by
 * palette while contrast does. Every targeted page gets this depth too.
 */
export const FULL_DEPTH = {
  name: 'full',
  widths: { dark: WIDTHS, light: WIDTHS.filter((width) => AXE_WIDTHS.has(width)) },
}

/**
 * Every other page URL. It keeps what varies per page — the content — at the widths where content
 * breaks: 390 (the phone, where a wide table or an unbreakable string overflows first), 1024 (the
 * narrowest content column once the sidebar is shown at 960) and 1440, in dark; and both extremes in
 * light, so axe reads the content's contrast in both palettes at both ends. What it drops, 480, 768
 * and 1280 in dark, is chrome that every page shares and the ten layout types already render.
 */
export const SWEEP_DEPTH = {
  name: 'sweep',
  widths: { dark: [390, 1024, 1440], light: [390, 1440] },
}

/** The one URL the reduced-motion pass visits. */
const REDUCED_MOTION_URL = '/ru/quick-start/'
/** Playwright's own default viewport, written down so the readiness wait has a width to expect. */
const REDUCED_MOTION_VIEWPORT = { width: 1280, height: 720 }

/**
 * The forced-colours pass visits the same page as the reduced-motion one, for the same reason: it
 * is one representative doc page carrying the header, the sidebar and prose at once. Both themes,
 * because the defect this exists for only occurs in one of them, and 1440px because the control it
 * measures is `display: none` below 768.
 */
const FORCED_COLORS_URL = '/ru/quick-start/'
const FORCED_COLORS_THEMES = ['dark', 'light']
const FORCED_COLORS_WIDTH = 1440

/**
 * The search-dialog pass: the local-search dialog, open, with results in the detailed list, read for
 * the contrast of every piece of text in it after compositing. Nothing else here can reach it. The
 * dialog exists only after a click and a query, so no per-page navigation renders it; and axe, which
 * the per-page pass runs, does not report the faded excerpts at all — measured with the dialog open
 * on 18.11.2026, axe returned no contrast result for text VitePress had faded to 2.46:1. The
 * measurement below composes each text colour through every ancestor's opacity and background, which
 * is what the reader sees.
 *
 * Same page as the other fixed passes. Both themes, at 1440px, where the dialog is a centred panel
 * rather than a full-screen sheet; the query is one the Russian index answers with many results, so
 * there are unselected results to read, which is where the fade lives.
 */
const SEARCH_DIALOG_URL = '/ru/quick-start/'
const SEARCH_DIALOG_QUERY = 'кошелёк'
const SEARCH_DIALOG_THEMES = ['dark', 'light']
const SEARCH_DIALOG_WIDTH = 1440
/** Fewer than this and the pass has not reached the state it exists for. */
const SEARCH_DIALOG_MIN_RESULTS = 3
/** How long the results and their transitions get to settle before the pass says it did not. */
const SEARCH_DIALOG_SETTLE_MS = 10_000
/** VitePress's own localStorage key for the "detailed list" toggle in VPLocalSearchBox. */
const SEARCH_DETAILED_LIST_KEY = 'vitepress:local-search-detailed-list'

/**
 * The focus-ring pass: Tab through the header, and read the ring every control it lands on draws.
 * Nothing else here presses a key. axe does not judge what a focus indicator looks like, and
 * check:contrast reads `--focus-ring` from the token files — it cannot see that a VitePress rule
 * outranks the `:focus-visible` that applies it. That is exactly how every `<button>` in the header,
 * the search button included, came to draw the browser's own `auto` ring instead of the theme's:
 * VitePress's `button:focus-visible` is (0,1,1) and `.DocSearch-Button:focus` is (0,2,0), against
 * the theme's bare (0,1,0). A VitePress upgrade can reintroduce it without touching a file here.
 *
 * The widths are where the header has different controls: 390 has the hamburger and the 55px icon
 * search button, 1024 the "extra navigation" flyout, 1440 the appearance switch and the search
 * field. Both themes, because the ring's colour is themed.
 */
const FOCUS_RING_URL = '/ru/quick-start/'
const FOCUS_RING_THEMES = ['dark', 'light']
const FOCUS_RING_WIDTHS = [390, 1024, 1440]
/** More Tab presses than the header has controls at any width; the walk stops when focus leaves it. */
const FOCUS_RING_MAX_TABS = 40
/** Where the walk counts a control as part of the header. The skip link comes first, before the bar. */
const FOCUS_RING_REGION = '.VPSkipLink, .VPNav, .VPLocalNav'
/**
 * Every control the walk must reach at each width, by name and selector — the header that width
 * actually has. A walk that reached only some of them measured only those, and used to pass: with
 * everything but the search button out of the Tab order, one ring was measured and the header was
 * reported fine. The lists are the Tab order this repository's header has; a control added to the
 * header is measured whether or not it is listed, a listed one that is not reached fails.
 */
const FOCUS_STOP = {
  skip: ['skip link', 'a.VPSkipLink'],
  title: ['site title', '.VPNavBarTitle a.title'],
  search: ['search button', '.DocSearch-Button'],
  cta: ['header button', '.VPNavBarMenu .VPNavBarMenuLink'],
  extra: ['"…" flyout', '.VPNavBarExtra .button'],
  appearance: ['theme switch', '.VPNavBarAppearance .VPSwitchAppearance'],
  // One stop per link, by address — a third element, compared as a normalised URL: by class alone,
  // reaching Telegram counted for X as well; by `href` as written, X at https://X.COM:443/… was
  // reached and reported missed.
  telegram: ['Telegram link', '.VPNavBarSocialLinks .VPSocialLink', SOCIAL_URLS.telegram],
  x: ['X link', '.VPNavBarSocialLinks .VPSocialLink', SOCIAL_URLS.x],
  toggle: ['EN/RU toggle', 'a.lang-toggle'],
  hamburger: ['hamburger', '.VPNavBarHamburger'],
  localMenu: ['sidebar menu button', '.VPLocalNav .menu'],
  outline: ['outline menu button', '.VPLocalNavOutlineDropdown > button'],
}
/**
 * Stops every CSS transition and animation while a ring is read, so what is read is the value the
 * ring settles at, with no clock involved. Waiting for animations to end was tried for three rounds
 * and every rule for which ones to wait for had a page it got wrong — a long decorative animation
 * on an ancestor failed a right ring, an infinite one on the ring passed a ring that vanished. The
 * known limits this buys: a ring that is animated is judged at rest, never mid-animation; animations
 * started from script (`element.animate()`) are not stopped by a stylesheet; and a ring that reaches
 * its final look only when a script reacts to `transitionend` or `animationend` is judged before
 * that, because with motion off those events never come. Neither this theme nor VitePress does
 * either.
 *
 * The selector is `*` raised to the weight of three ids with `:not(#…)`, which matches every element:
 * as plain `*` it had no weight, and a page rule written `.DocSearch-Button { transition: … !important }`
 * outranked it, so the ring was read mid-transition after all. A `transition` in an inline `style`
 * with `!important` still outranks it; neither this theme nor VitePress writes one.
 */
const ANY_ELEMENT = '*:not(#check-layout-freeze):not(#check-layout-freeze):not(#check-layout-freeze)'
export const FREEZE_MOTION_CSS =
  `${ANY_ELEMENT}, ${ANY_ELEMENT}::before, ${ANY_ELEMENT}::after { transition: none !important; animation: none !important; }`

export const FOCUS_RING_STOPS = {
  390: ['skip', 'title', 'search', 'toggle', 'hamburger', 'localMenu', 'outline'].map((key) => FOCUS_STOP[key]),
  1024: ['skip', 'title', 'search', 'cta', 'extra', 'toggle', 'outline'].map((key) => FOCUS_STOP[key]),
  1440: ['skip', 'title', 'search', 'cta', 'appearance', 'telegram', 'x', 'toggle'].map((key) => FOCUS_STOP[key]),
}

/** WCAG 1.4.3: 4.5:1 for text, 3:1 for large text (24px, or 18.66px at weight 700 and up). */
export const textContrastFloor = (fontSizePx, fontWeight) =>
  fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700) ? 3 : 4.5
/** WCAG 1.4.11: a control boundary. */
export const BOUNDARY_CONTRAST_FLOOR = 3

/**
 * A computed colour as `{ r, g, b, a }`, or null. Chromium serialises computed sRGB colours as
 * `rgb()`/`rgba()` with commas, and as `color(srgb …)` when a colour function produced them; both
 * are read. Anything else is null, and the caller reports it rather than guessing.
 */
export const parseComputedColour = (text) => {
  const value = (text ?? '').trim()
  if (value === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  let m = value.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?))?\s*\)$/u)
  if (m) {
    const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1)
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a }
  }
  m = value.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/u)
  if (m) {
    const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1)
    return { r: Number(m[1]) * 255, g: Number(m[2]) * 255, b: Number(m[3]) * 255, a }
  }
  return null
}

const over = (source, below) => ({
  r: source.r * source.a + below.r * (1 - source.a),
  g: source.g * source.a + below.g * (1 - source.a),
  b: source.b * source.a + below.b * (1 - source.a),
})
const mix = (top, below, opacity) => ({
  r: top.r * opacity + below.r * (1 - opacity),
  g: top.g * opacity + below.g * (1 - opacity),
  b: top.b * opacity + below.b * (1 - opacity),
})

/**
 * What one pixel of text, and one pixel of the ground right beside it, look like on screen.
 *
 * `layers` runs from the root element down to the element that holds the text, each with its own
 * background and opacity; the canvas under the root is white. An element with `opacity` below 1 is
 * a group: everything inside it — its background, its descendants' backgrounds, the glyph — is
 * painted first and the result blended over what is below at that opacity. Source-over is linear,
 * so blending "the group painted over the ground" with the ground itself is exactly that.
 * Background images, gradients and shadows are not modelled — see collectSearchDialogSamples for
 * the one gradient the dialog has. Channels stay fractional through the stack and are rounded to
 * the 8-bit pixel once, at the end.
 */
export const compositePixel = (layers, foreground) => {
  const paint = (index, below, withText) => {
    if (index === layers.length) return withText ? over(foreground, below) : below
    const { background, opacity } = layers[index]
    const painted = paint(index + 1, over(background, below), withText)
    return opacity >= 1 ? painted : mix(painted, below, Math.max(0, opacity))
  }
  const canvas = { r: 255, g: 255, b: 255 }
  // The screen shows an 8-bit pixel, so the result is rounded once, at the end.
  const pixel = ({ r, g, b }) => ({ r: Math.round(r), g: Math.round(g), b: Math.round(b) })
  return { text: pixel(paint(0, canvas, true)), ground: pixel(paint(0, canvas, false)) }
}

const channel = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const luminanceOf = ({ r, g, b }) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
export const contrastRatio = (a, b) => {
  const [hi, lo] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export const BORDER_SIDES = ['top', 'right', 'bottom', 'left']
/**
 * The four sides of one computed style, each read from its own longhands. Self-contained, because
 * it is handed to the page by source: `collectSearchDialogSamples` runs there and calls it.
 */
export const readBorderSides = (style) =>
  ['top', 'right', 'bottom', 'left'].map((side) => {
    const cap = side[0].toUpperCase() + side.slice(1)
    return {
      side,
      style: style[`border${cap}Style`],
      width: style[`border${cap}Width`],
      colour: style[`border${cap}Color`],
    }
  })
/** A computed border side that paints: a style other than none/hidden, and a width above zero. */
export const isDrawnBorder = (style, width) =>
  style !== 'none' && style !== 'hidden' && Number.parseFloat(width) > 0

/**
 * The page's address and the base its links resolve against, whether the page has the article container at all, and every heading in it, with its permalink's
 * name — `null` when it has no permalink — and the text it shows. Read from the headings, not from
 * the permalinks: started from the links, a page whose permalinks all vanished (a renamed class, a
 * dropped plugin) read as an empty list and passed. Read in the page, so self-contained. The shown
 * text is the heading's own nodes minus the permalink, whose only content is a zero-width space.
 */
export const collectHeadingAnchors = () => ({
  page: location.href,
  base: document.baseURI,
  container: document.querySelector('.vp-doc') !== null,
  headings: [...document.querySelectorAll('.vp-doc :is(h1, h2, h3, h4, h5, h6)')].map((heading) => {
    const anchor = heading.querySelector(':scope > a.header-anchor')
    const shown = [...heading.childNodes]
      .filter((node) => node !== anchor)
      .map((node) => node.textContent)
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      id: heading.id,
      label: anchor ? anchor.getAttribute('aria-label') ?? '' : null,
      href: anchor ? anchor.getAttribute('href') : null,
      shown,
    }
  }),
})

/** A page in a locale tree is an article; the root picker is not — it has no article container. */
export const isArticle = (url) => /^\/(ru|en)\//.test(url)

/** Characters a heading's markdown source carries and its rendered text never does. */
const MARKDOWN_SOURCE_SYNTAX = /[{}`*]/
/** Quote marks, dropped before comparing: a Russian name nests a heading's own «…» as „…“. */
const QUOTE_MARKS = /[«»„“"]/g
const withoutQuotes = (text) => text.replace(QUOTE_MARKS, '')

/**
 * A permalink names its heading, and only its heading. VitePress builds the name from the heading's
 * markdown SOURCE, so a heading pinned to its old anchor — `## Text {#old-anchor}`, which AGENTS.md
 * requires whenever deployed heading text changes — announced the pin as part of its name: "Permalink
 * to "1. Откройте рабочую область {#1-otkroyte-workspace}"", on 116 headings. The name is read
 * against the text the heading renders, so the wording around it is free to be localised.
 *
 * Every heading the article has must carry one, and it must lead to that heading: `href="#id"`. A
 * permalink with no `href` is no link at all — not focusable, not followed — and passed as long as
 * its name was right.
 *
 * An article with no headings is a legitimate page —
 * a contact page that is one paragraph — and owes none. What an article must have is the container
 * this looks in: without it, nothing was read, and that is the finding.
 */
/**
 * The heading id a permalink leads to on `page`, percent-decoding included, or null when it leads off
 * the page or nowhere. Resolved the way a click resolves it — against the document's base, which a
 * `<base>` element can move away from the page — and then compared with the page itself, so `#id`,
 * `/ru/quick-start/#id` and the full address all lead to the same heading: only `#id` used to count,
 * and a permalink written with the page's path — which opens the right fragment — was failed. And
 * resolved against the page instead of the base, `./#id` under `<base href="/en/">` was taken for a
 * link on the Russian page while the browser opened the English one.
 */
const fragmentOnPage = (href, page, base = page) => {
  try {
    const here = new URL(page)
    const target = new URL(href, base)
    const samePage = target.origin === here.origin && target.pathname === here.pathname && target.search === here.search
    return samePage && target.hash ? decodeURIComponent(target.hash.slice(1)) : null
  } catch {
    return null
  }
}

export const headingAnchorProblems = ({ page = 'about:blank', base = page, container, headings }, { article = true } = {}) => {
  const problems = []
  if (article && !container) {
    problems.push('no .vp-doc on this article, so no heading or permalink was read — the article is not where this check looks')
  }
  for (const { id, label, href, shown } of headings) {
    if (label === null) {
      problems.push(`#${id}: the heading "${shown}" has no permalink`)
      continue
    }
    if (!id) {
      problems.push(`the heading "${shown}" has no id, so its permalink cannot lead to it`)
      continue
    }
    if (href === null) {
      problems.push(`#${id}: its permalink has no href, so it is not a link`)
      continue
    }
    if (fragmentOnPage(href, page, base) !== id) {
      problems.push(`#${id}: its permalink leads to "${href}", not to its own heading`)
      continue
    }
    if (!label) {
      problems.push(`#${id}: its permalink has no accessible name`)
      continue
    }
    if (!withoutQuotes(label).includes(withoutQuotes(shown))) {
      problems.push(`#${id}: its permalink is announced as "${label}", which does not contain the heading's text "${shown}"`)
      continue
    }
    const around = withoutQuotes(label).replace(withoutQuotes(shown), '')
    if (MARKDOWN_SOURCE_SYNTAX.test(around)) {
      problems.push(`#${id}: its permalink is announced as "${label}" — markdown source the heading does not show`)
    }
  }
  return problems
}

/**
 * Everything a screen reader announces that a sighted reader is not shown as page text, read in the
 * page under `rootSelector`, each with the language it will be spoken in — the nearest `lang`. Self-
 * contained, because it is handed to the page by source.
 *
 * That is the naming attributes, the text VitePress hides with `.visually-hidden`, and the one label
 * painted by CSS: the code-copy button's "Copied", which is a custom property's value.
 */
export const collectSpokenLabels = (rootSelector) => {
  const root = document.querySelector(rootSelector)
  if (!root) return []
  const NAMING_ATTRIBUTES = ['aria-label', 'aria-description', 'aria-roledescription', 'title', 'alt', 'placeholder']
  const langOf = (element) => element.closest('[lang]')?.getAttribute('lang') ?? ''
  const where = (element) => {
    const component = element.closest('[class*="VP"]')?.className.split(/\s+/).find((name) => name.startsWith('VP'))
    const own = `${element.tagName.toLowerCase()}${element.classList[0] ? `.${element.classList[0]}` : ''}`
    return component && component !== element.classList[0] ? `${component} ${own}` : own
  }
  const labels = []
  for (const element of [root, ...root.querySelectorAll('*')]) {
    for (const source of NAMING_ATTRIBUTES) {
      const text = element.getAttribute(source)?.replace(/\s+/g, ' ').trim()
      if (!text) continue
      const shown = element.textContent.replace(/\s+/g, ' ').trim()
      labels.push({ where: where(element), source, text, lang: langOf(element), repeatsShownText: text === shown })
    }
    if (element.matches('.visually-hidden, .sr-only')) {
      const text = element.textContent.replace(/\s+/g, ' ').trim()
      if (text) labels.push({ where: where(element), source: 'visually hidden text', text, lang: langOf(element) })
    }
  }
  const copyButton = root.querySelector('button.copy')
  if (copyButton) {
    const painted = getComputedStyle(copyButton).getPropertyValue('--vp-code-copy-copied-text-content').trim()
    const text = painted.replace(/^(['"])(.*)\1$/, '$2')
    if (text) labels.push({ where: where(copyButton), source: 'CSS content once copied', text, lang: langOf(copyButton) })
  }
  return labels
}

/**
 * The labelled controls a page must have, and where each one's label lives. The language verdict
 * below reads the labels that exist, so a label that disappeared — an `aria-label` dropped by a
 * VitePress upgrade or by a bad rewrite in chromeLabels.ts — fell out of it silently: at 1440 the
 * hamburger lost its name and nothing here said so. `min` is how many must be found; a control
 * that is found must carry its label whatever `min` says. `article` entries are owed only by a page
 * in a locale tree — the root picker has no sidebar and no previous / next pair.
 *
 * A `source` is where the label is read from: `text`, an attribute, or `name` — the accessible name
 * as a browser computes it from the two attributes that give a landmark one: the text of the
 * elements `aria-labelledby` names, or, when that is empty, `aria-label`. The three landmarks are
 * read that way, from the `<nav>`: read as the hidden span's own text, a nav whose `aria-labelledby`
 * was removed lost its name for a screen reader and passed, because the span and its text were still
 * there; read as `aria-labelledby` alone, a nav named directly by `aria-label` failed. A source starting `--` is a custom
 * property's computed value, quotes dropped: the "Copied" the copy button paints once clicked.
 *
 * `per` makes the count owed the number of elements that selector finds — narrowed to those with
 * a class token starting `perClassPrefix` and with `perHas` inside them, when those are given:
 * every code block owes its own copy button. With `min: 0` and no
 * `per`, a page whose copy buttons all vanished owed none and passed.
 */
/**
 * A fenced code block as VitePress renders it from markdown: an element with a class token that
 * starts `language-` — `language-text`, read from classList, not as a substring, so
 * `plain-language-example` is not one — and a `<pre>` as its direct child. A prose note written
 * `<div class="language-note">` has no `<pre>` and is not one either. Known limit: VitePress never
 * puts anything between the two, so a `<pre>` wrapped in another element is not counted as a code
 * block, and a copy button missing from it is not noticed.
 */
const CODE_BLOCK = { per: '.vp-doc [class*="language-"]', perClassPrefix: 'language-', perHas: ':scope > pre' }

export const PAGE_LABEL_CONTRACT = [
  { name: 'skip link', selector: '.VPSkipLink', source: 'text', min: 1 },
  { name: 'header link list', selector: 'nav.VPNavBarMenu', source: 'name', min: 1 },
  { name: 'hamburger', selector: '.VPNavBarHamburger', source: 'aria-label', min: 1 },
  { name: '"…" flyout', selector: '.VPNavBarExtra > .button', source: 'aria-label', min: 1 },
  { name: 'language flyout', selector: '.VPNavBarTranslations > .button', source: 'aria-label', min: 1 },
  { name: 'EN/RU toggle', selector: 'a.lang-toggle', source: 'aria-label', min: 1 },
  { name: 'theme switch', selector: '.VPSwitchAppearance', source: 'title', min: 1 },
  { name: 'social link', selector: '.VPSocialLink', source: 'aria-label', min: 1 },
  { name: 'sidebar', selector: 'nav#VPSidebarNav', source: 'name', min: 1, article: true },
  { name: 'previous / next pair', selector: 'nav.prev-next', source: 'name', min: 1, article: true },
  { name: 'code copy button', selector: '.vp-doc button.copy', source: 'title', min: 0, ...CODE_BLOCK },
  { name: 'code copy confirmation', selector: '.vp-doc button.copy', source: '--vp-code-copy-copied-text-content', min: 0, ...CODE_BLOCK },
]

/**
 * The open search dialog's own labels — four key hints and three icon buttons. The key hints are
 * read in the dialog's footer only: a result excerpt is the article's own text, and an article that
 * writes <kbd>Tab</kbd> put an unlabelled `kbd` in the dialog that no reader announces as a hint.
 */
export const SEARCH_DIALOG_LABEL_CONTRACT = [
  { name: 'key hint', selector: '.VPLocalSearchBox .search-keyboard-shortcuts kbd', source: 'aria-label', min: 4 },
  { name: 'back button', selector: '.VPLocalSearchBox .back-button', source: 'title', min: 1 },
  { name: 'detailed-list toggle', selector: '.VPLocalSearchBox .toggle-layout-button', source: 'title', min: 1 },
  { name: 'clear button', selector: '.VPLocalSearchBox .clear-button', source: 'title', min: 1 },
]

/**
 * For each contract entry: how many controls matched, how many of those carry no label, and — for
 * an entry with `per` — how many it owes.
 */
export const collectLabelContract = (contract) =>
  contract.map(({ name, selector, source, per, perClassPrefix, perHas }) => {
    const found = [...document.querySelectorAll(selector)]
    const named = (element) =>
      (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    const painted = (element) => getComputedStyle(element).getPropertyValue(source).trim().replace(/^(['"])(.*)\1$/, '$2')
    const labelOf = (element) =>
      (source === 'text'
        ? element.textContent
        : source === 'name'
          ? named(element).trim() || element.getAttribute('aria-label') || ''
          : source.startsWith('--')
            ? painted(element)
            : element.getAttribute(source) ?? ''
      ).replace(/\s+/g, ' ').trim()
    return {
      name,
      selector,
      source,
      found: found.length,
      unlabelled: found.filter((element) => !labelOf(element)).length,
      ...(per
        ? {
            owed: [...document.querySelectorAll(per)].filter(
              (owner) =>
                (!perClassPrefix || [...owner.classList].some((token) => token.startsWith(perClassPrefix))) &&
                (!perHas || owner.querySelector(perHas)),
            ).length,
          }
        : {}),
    }
  })

const LABEL_SOURCE_NAMES = {
  text: 'text',
  name: 'accessible name (aria-labelledby that names any text, or aria-label)',
  '--vp-code-copy-copied-text-content': 'text to show once copied',
}

/** A contract entry found fewer times than it is owed, or found without its label, is a problem. */
export const labelContractProblems = (seen, contract, { article }) => {
  const problems = []
  for (const entry of contract) {
    const result = seen.find(({ name }) => name === entry.name)
    const owed = entry.article && !article ? 0 : Math.max(entry.min, result?.owed ?? 0)
    if (!result) {
      problems.push(`the ${entry.name} (${entry.selector}) was not read at all`)
      continue
    }
    if (result.found < owed) {
      const per = entry.per ? `, one per code block (${entry.perClassPrefix ?? ''}… with ${entry.perHas ?? 'anything'})` : ''
      problems.push(`the ${entry.name} (${entry.selector}) was found ${result.found} time(s), not at least ${owed}${per} — its label was NOT read`)
    }
    if (result.unlabelled > 0) {
      problems.push(`the ${entry.name} (${entry.selector}): ${result.unlabelled} of ${result.found} carry no ${LABEL_SOURCE_NAMES[entry.source] ?? entry.source}`)
    }
  }
  return problems
}

/** Names that are Latin in the Russian product too, so a Latin label made only of one is no defect. */
const NAMES_KEPT_IN_LATIN = new Set(['AntiDrain', 'AntiDrain Docs', 'Telegram', 'X', 'EN', 'RU', 'FAQ'])
/** Quoted text inside a label is the page's own words — a heading, a query — not the label's. */
const QUOTED_TEXT = /"[^"]*"|«[^»]*»/g
const LATIN_WORD = /[A-Za-z]{2,}/
const CYRILLIC = /[А-Яа-яЁё]/

/**
 * A label spoken in Russian must be Russian. VitePress ships its chrome labels in English, and the
 * ones the theme config cannot reach stayed English on every Russian page: "Skip to content",
 * "mobile navigation", "Permalink to "…"", "Copy Code" and more, read by a Russian voice. A label
 * fails when, quotes aside, it has Latin words and no Cyrillic — so a Russian label carrying a
 * product term that stays Latin (`Перевод по подписи (Permit)`) passes, and so does an English
 * label inside an element that declares itself English, and a label that only repeats the text its
 * element already shows — the outline's `title` on a glossary heading such as "nonce" says nothing
 * the page does not. The mirror holds on an English page: a label there with Cyrillic in it, quotes
 * aside, is Russian read by an English voice — the EN/RU toggle said «Переключить на русский» on
 * every English page. One finding per label pattern, counted, so a page with forty headings reports
 * its permalinks once.
 */
export const untranslatedLabelProblems = (labels) => {
  const patterns = new Map()
  for (const { where, source, text, lang, repeatsShownText } of labels) {
    if (repeatsShownText || NAMES_KEPT_IN_LATIN.has(text)) continue
    const own = text.replace(QUOTED_TEXT, '"…"')
    const russianPage = /^ru\b/i.test(lang)
    const wrong = russianPage
      ? LATIN_WORD.test(own) && !CYRILLIC.test(own)
      : /^en\b/i.test(lang) && CYRILLIC.test(own)
    if (!wrong) continue
    const language = russianPage ? 'English on a Russian page' : 'Russian on an English page'
    const key = `${where}\u0000${source}\u0000${own}`
    const seen = patterns.get(key) ?? { where, source, own, language, count: 0 }
    seen.count += 1
    patterns.set(key, seen)
  }
  return [...patterns.values()].map(({ where, source, own, language, count }) =>
    `${where}: its ${source} "${own}" is ${language}${count > 1 ? ` (${count} times)` : ''}`)
}

/**
 * The header and the footer, as rendered: each one's text, and the text of every link it holds to
 * each of the product's places (`places` maps a place to its full URL), with the page's language.
 * Read as rendered text rather than as what is visible at this width: the header button is hidden
 * below 768px and the footer behind every sidebar, and a wrong name there is still the name the
 * next width or page shows. A region that is not found is reported as absent, not skipped. A link
 * goes to a place when its URL, normalised the way the browser resolves it, is the place's: the
 * `href` as written is not compared, because `https://ANTIDRAIN.me:443/workspace` goes to the same
 * page and was reported as no link at all. Self-contained, because it is handed to the page.
 */
export const collectChromeText = (places) => ({
  lang: document.documentElement.getAttribute('lang') ?? '',
  regions: [['header', '.VPNav'], ['footer', '.VPFooter']].map(([region, selector]) => {
    const element = document.querySelector(selector)
    if (!element) return { region, present: false, text: '', links: {} }
    // Text node by text node, so two blocks with no space between them ("…affiliate" then
    // "AntiDrain") do not run together into one word that no boundary can find.
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const parts = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent)
    const normalised = (url) => {
      try {
        return new URL(url, document.baseURI).href
      } catch {
        return null
      }
    }
    const links = Object.fromEntries(
      Object.entries(places).map(([place, href]) => [
        place,
        [...element.querySelectorAll('a')]
          .filter((link) => link.hasAttribute('href') && normalised(link.getAttribute('href')) === normalised(href))
          .map((link) => link.textContent.replace(/\s+/g, ' ').trim()),
      ]),
    )
    return { region, present: true, text: parts.join(' ').replace(/\s+/g, ' ').trim(), links }
  }),
})

/**
 * Each place's full URL, as the header and the footer link to it, per language: a Russian page links
 * the Russian screen (`/ru/workspace`), an English one the unprefixed one. Derived from `placeUrl`,
 * the function config.ts builds the links with, so the two cannot disagree about a host or a prefix.
 */
export const PLACE_URLS = Object.fromEntries(
  ['en', 'ru'].map((lang) => [lang, Object.fromEntries([...Object.keys(PLACE_PATHS), 'home'].map((place) => [place, placeUrl(lang, place)]))]),
)

/**
 * The language a route's chrome must be in, read from the route and from nothing the page says about
 * itself: `/ru/…` is Russian, every other route — `/en/…` and the root picker — is English. The
 * document's own `lang` used to decide this, which let a Russian page that said `lang="en"` be judged
 * as an English one and pass with English chrome.
 */
export const routeLocale = (url) => (/^\/ru(?:\/|$)/.test(url) ? 'ru' : 'en')

/** The footer's link to the product's home reads exactly this, in both languages. */
export const FOOTER_HOME_TEXT = 'antidrain.me'

/**
 * The header and the footer name two places in the product exactly as the site does — `PLACES` in
 * chromeLabels.ts, copied from its catalogs — link by link: the footer's link to each place, and on
 * an article the header button. Exact, because a ban on the two old words let any other wrong name
 * through ("Dashboard · Rewards" passed), and present, because a region that was not found used to
 * read as an empty list that passed. The old words stay banned across the whole text as well: in
 * Latin on a Russian page, in lower case on an English one, which is how the docs' own names were
 * written and the site's never are.
 *
 * The locale is the route's (`routeLocale`), never the document's own claim, and the document's `lang`
 * must agree with it. The footer also owes its brand link: the text `antidrain.me`, pointing at the
 * home of the product in the route's language — `https://www.antidrain.me/` for English,
 * `https://www.antidrain.me/ru` for Russian — so a brand link replaced by another text, or one that
 * still points at the English home from a Russian page, fails.
 */
const PLACE_WORDS_IN_LATIN = /\b(workspace|affiliate)\b/gi
const PLACE_WORDS_LOWER_CASE = /\b(workspace|affiliate)\b/g

export const chromePlaceNameProblems = ({ lang, regions }, { article, locale }) => {
  const problems = []
  const russian = locale === 'ru'
  if (!new RegExp(`^${locale}\\b`, 'i').test(lang)) {
    problems.push(`the document's lang is "${lang}" on a route that is ${locale}, so its chrome is announced in the wrong language`)
  }
  const names = PLACES[locale]
  const urls = PLACE_URLS[locale]
  const owed = {
    header: { workspace: article ? names.openWorkspace : null },
    footer: { workspace: names.workspace, referral: names.referral, home: FOOTER_HOME_TEXT },
  }
  for (const region of ['header', 'footer']) {
    const seen = regions.find((candidate) => candidate.region === region)
    if (!seen?.present) {
      problems.push(`the ${region} was not found, so the names of the product's places were NOT read`)
      continue
    }
    for (const [place, name] of Object.entries(owed[region])) {
      const texts = seen.links[place] ?? []
      if (name === null) continue
      if (texts.length === 0) problems.push(`the ${region} has no link to ${urls[place]} — it should say "${name}"`)
      for (const text of texts) {
        if (text !== name) problems.push(`the ${region} calls ${urls[place]} "${text}" — the site says "${name}"`)
      }
    }
    const found = seen.text.match(russian ? PLACE_WORDS_IN_LATIN : PLACE_WORDS_LOWER_CASE)
    if (!found) continue
    const words = [...new Set(found)].map((word) => `"${word}"`).join(', ')
    problems.push(
      russian
        ? `the ${region} names ${words} in Latin on a Russian page — the site says «${names.workspace}» / «${names.referral}»: "${seen.text.slice(0, 120)}"`
        : `the ${region} names ${words} in lower case — the site says "${names.workspace}" / "${names.referral}": "${seen.text.slice(0, 120)}"`,
    )
  }
  return problems
}

/**
 * The focused element's ring, read in the page. Self-contained, because it is handed to the page by
 * source. `null` when nothing but the body has focus.
 *
 * `expected` is the theme's own ring, resolved from `var(--focus-ring)` on a probe element in the
 * same document, so the verdict compares with the token rather than with a colour written here.
 * `layers` are the backgrounds the ring is painted over, root first: for a ring outside the control
 * they stop at its parent, for one drawn inside it they include the control itself.
 */
export const collectFocusRingSample = (regionSelector, stops = []) => {
  const element = document.activeElement
  if (!element || element === document.body || element === document.documentElement) return null

  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;left:-9999px;outline:var(--focus-ring)'
  document.body.appendChild(probe)
  const probeStyle = getComputedStyle(probe)
  const expected = { style: probeStyle.outlineStyle, width: probeStyle.outlineWidth, colour: probeStyle.outlineColor }
  probe.remove()

  // A stop with an address is reached when the control's link resolves to it, as the browser does.
  const goesTo = (href) => {
    try {
      const own = element.getAttribute('href')
      return own !== null && new URL(own, document.baseURI).href === new URL(href, document.baseURI).href
    } catch {
      return false
    }
  }
  const style = getComputedStyle(element)
  const rect = element.getBoundingClientRect()
  const extent = Number.parseFloat(style.outlineOffset) + Number.parseFloat(style.outlineWidth)
  const inside = extent <= 0
  const layers = []
  for (let node = inside ? element : element.parentElement; node; node = node.parentElement) {
    const nodeStyle = getComputedStyle(node)
    layers.unshift({ background: nodeStyle.backgroundColor, opacity: nodeStyle.opacity })
  }
  const label = (element.getAttribute('aria-label') || element.textContent || element.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  return {
    what: `${element.tagName.toLowerCase()}${element.classList.length ? `.${[...element.classList][0]}` : ''} "${label}"`,
    inRegion: Boolean(element.closest(regionSelector)),
    stops: stops.filter(([, selector, href]) => element.matches(selector) && (!href || goesTo(href))).map(([name]) => name),
    focusVisible: element.matches(':focus-visible'),
    style: style.outlineStyle,
    width: style.outlineWidth,
    colour: style.outlineColor,
    // The ring's outer edge: the border box moved out by offset + width, or in when that is negative.
    ring: { top: rect.top - extent, left: rect.left - extent, bottom: rect.bottom + extent, right: rect.right + extent },
    viewport: { width: innerWidth, height: innerHeight },
    layers,
    expected,
  }
}

/**
 * The focused control's ring at rest: `css` (FREEZE_MOTION_CSS) is added to the page, the ring read
 * with `collect` (collectFocusRingSample, handed in by source like readBorderSides), and the style
 * taken away again a frame later, so the page goes on as it was. Read in the page, so self-contained.
 * A style is applied to getComputedStyle at once, so the read sees every transition at its end.
 */
export const readRingAtRest = async (collect, regionSelector, stops, css) => {
  const style = document.createElement('style')
  style.setAttribute('data-check-layout', 'freeze-motion')
  style.textContent = css
  document.head.appendChild(style)
  try {
    return collect(regionSelector, stops)
  } finally {
    await new Promise((resolve) => requestAnimationFrame(() => resolve()))
    style.remove()
  }
}

/**
 * The verdict on one walk. `samples` are what `collectFocusRingSample` returned for each control
 * inside the region, in Tab order; `required` is the width's FOCUS_RING_STOPS. A walk that measured
 * nothing, or missed any control the width's header has, fails, because a pass that reached only
 * some controls would otherwise report the header fine on the strength of those.
 */
export const judgeFocusRings = (samples, required) => {
  if (!Array.isArray(required) || required.length === 0) {
    throw new Error('judgeFocusRings needs the controls the walk must reach; a walk with none required proves nothing')
  }
  const problems = []
  let lowest = null
  if (samples.length === 0) {
    problems.push('Tab never landed on a header control, so no focus ring was measured')
  }
  for (const [name, selector, href] of required) {
    if (!samples.some((sample) => sample.stops?.includes(name))) {
      problems.push(`Tab never reached the ${name} (${selector}${href ? ` to ${href}` : ''}), so its focus ring was NOT measured`)
    }
  }
  for (const sample of samples) {
    const { expected } = sample
    if (!sample.focusVisible) {
      problems.push(`${sample.what}: took keyboard focus without matching :focus-visible, so no ring rule applies to it`)
      continue
    }
    if (sample.style !== expected.style || sample.width !== expected.width || sample.colour !== expected.colour) {
      problems.push(
        `${sample.what}: draws "${sample.style} ${sample.width} ${sample.colour}", not the theme's ` +
          `"${expected.style} ${expected.width} ${expected.colour}" — a rule outranks :focus-visible on it`,
      )
      continue
    }
    const { ring, viewport } = sample
    const clipped = [
      ring.top < 0 ? 'top' : null,
      ring.left < 0 ? 'left' : null,
      ring.bottom > viewport.height ? 'bottom' : null,
      ring.right > viewport.width ? 'right' : null,
    ].filter(Boolean)
    if (clipped.length) {
      problems.push(
        `${sample.what}: its ring runs off the viewport at the ${clipped.join(' and ')} edge, so that side ` +
          'is never painted — draw it inside the control (see base.css)',
      )
      continue
    }
    const colour = parseComputedColour(sample.colour)
    const layers = sample.layers.map(({ background, opacity }) =>
      ({ background: parseComputedColour(background), opacity: Number(opacity) }))
    if (!colour || layers.some((layer) => !layer.background || Number.isNaN(layer.opacity))) {
      problems.push(`${sample.what}: a ring or background colour could not be parsed, so its contrast was NOT measured`)
      continue
    }
    const { text: painted, ground } = compositePixel(layers, colour)
    const ratio = contrastRatio(painted, ground)
    if (!lowest || ratio < lowest.ratio) lowest = { ratio, what: sample.what }
    if (ratio < BOUNDARY_CONTRAST_FLOOR) {
      problems.push(`${sample.what}: its ring is ${ratio.toFixed(2)}:1 on what it is painted over, floor is ${BOUNDARY_CONTRAST_FLOOR}:1`)
    }
  }
  return { problems, lowest, measured: samples.length }
}

/**
 * Whether the pass reached the state it exists for, judged from what was MEASURED rather than from
 * what the DOM holds: results hidden by a stylesheet are still in the DOM, and counting nodes let a
 * dialog with every result `display: none` pass on five samples. `seen` is what
 * `collectSearchDialogSamples` returns.
 */
export const searchDialogCoverageProblems = (seen) => {
  const problems = []
  if (seen.missing) return [`${seen.missing} is not in the page, so the dialog did not open`]
  if (!(seen.measured?.fadedExcerptTexts > 0)) {
    problems.push('no text of an unselected excerpt was measured, so the faded state was NOT measured')
  }
  if (!seen.measured?.selectedRendered) problems.push('no selected result is rendered, so its border was NOT measured')
  else if (!(seen.measured.selectedTexts > 0)) problems.push('no text of the selected result was measured')
  if (!seen.measured?.searchInputRendered) problems.push('the search input is not rendered')
  if (!seen.measured?.searchInputFocused) problems.push('the search input itself does not hold focus')
  if (!seen.measured?.focusedFieldRendered) {
    problems.push('the search field is not rendered with focus, so its focused border was NOT measured')
  }
  return problems
}

/**
 * The verdict on what the dialog measured, as a pure function over raw computed strings.
 *
 * A text sample is `{ kind: 'text', text, where, colour, fontSize, fontWeight, layers }`: the glyph
 * pixel is the text colour painted at the bottom of `layers`, the ground is the same stack without
 * it. A boundary sample is `{ kind: 'boundary', what, sides, layers, against: [{ what, layers }] }`,
 * with `sides` the four computed `{ side, style, width, colour }`. A side is drawn only when its
 * style is neither `none` nor `hidden` and its width is above zero, and every side must be drawn: a
 * border that is not there marks nothing, whatever colour it computes to. Each drawn side's pixel is
 * its colour painted through its own element's stack — so an ancestor's opacity fades it exactly as
 * it fades the glyphs — and each `against` is a neighbouring pixel with nothing painted on it.
 * Anything that cannot be read is a problem, never a skipped sample.
 *
 * Returns the problems and the lowest ratio seen, so the success line can say how close it came.
 */
export const judgeSearchDialog = (samples) => {
  const problems = []
  let lowest = null
  const note = (ratio, label) => { if (lowest === null || ratio < lowest.ratio) lowest = { ratio, label } }
  /** Parsed layers, or the raw value that could not be read. */
  const readLayers = (layers) => {
    const parsed = layers.map((layer) => ({ background: parseComputedColour(layer.background), opacity: Number(layer.opacity) }))
    const at = parsed.findIndex((layer) => layer.background === null || !Number.isFinite(layer.opacity))
    return at === -1 ? { parsed } : { unread: `${layers[at].background} at opacity ${layers[at].opacity}` }
  }

  for (const sample of samples) {
    const own = readLayers(sample.layers)

    if (sample.kind === 'text') {
      const label = `"${sample.text}"`
      const colour = parseComputedColour(sample.colour)
      if (colour === null) { problems.push(`${label}: colour ${JSON.stringify(sample.colour)} could not be read, so it was NOT measured`); continue }
      if (own.unread) { problems.push(`${label}: a layer (${own.unread}) could not be read, so it was NOT measured`); continue }
      const painted = compositePixel(own.parsed, colour)
      const ratio = contrastRatio(painted.text, painted.ground)
      const floor = textContrastFloor(sample.fontSize, sample.fontWeight)
      note(ratio, label)
      if (ratio < floor) {
        problems.push(`${label}: ${ratio.toFixed(2)}:1 after compositing (need ${floor}:1) — ${sample.colour} in ${sample.where}`)
      }
      continue
    }

    if (own.unread) { problems.push(`${sample.what}: a layer (${own.unread}) could not be read, so it was NOT measured`); continue }
    if (!Array.isArray(sample.sides) || sample.sides.length !== BORDER_SIDES.length) {
      problems.push(`${sample.what}: its four sides were not read, so it was NOT measured`)
      continue
    }
    for (const { side, style, width, colour: raw } of sample.sides) {
      const label = `${sample.what} (${side})`
      if (!isDrawnBorder(style, width)) {
        problems.push(`${label} is not drawn — style ${style}, width ${width} — so nothing marks it`)
        continue
      }
      const colour = parseComputedColour(raw)
      if (colour === null) { problems.push(`${label}: colour ${JSON.stringify(raw)} could not be read, so it was NOT measured`); continue }
      const painted = compositePixel(own.parsed, colour)
      for (const neighbour of sample.against) {
        const beside = readLayers(neighbour.layers)
        if (beside.unread) { problems.push(`${label} against ${neighbour.what}: a layer (${beside.unread}) could not be read, so it was NOT measured`); continue }
        const ratio = contrastRatio(painted.text, compositePixel(beside.parsed, colour).ground)
        note(ratio, `${label} against ${neighbour.what}`)
        if (ratio < BOUNDARY_CONTRAST_FLOOR) {
          problems.push(`${label} against ${neighbour.what}: ${ratio.toFixed(2)}:1 (need ${BOUNDARY_CONTRAST_FLOOR}:1) — ${raw}`)
        }
      }
    }
  }
  if (samples.length === 0) problems.push('no samples were collected, so nothing in the dialog was measured')
  return { problems, lowest }
}

/**
 * Runs inside the page, so it is self-contained: what the reader of the open search dialog sees,
 * as raw computed strings for `judgeSearchDialog`.
 *
 * Every rendered, non-blank text node in the dialog, with the background and opacity of every
 * element from the root down to the one holding it — the stack `compositePixel` paints. Samples that
 * would paint identically are folded into one, keeping the first text as the label and a count. The
 * query in the input is text too, and is not a text node, so it is read from the input. Two
 * boundaries, each side of each read as computed and measured against the pixel inside it and the
 * pixel outside it: the selected result's border, which is the only thing that marks it, and the
 * search field's border while it holds focus. `measured` counts what was actually measured, for
 * `searchDialogCoverageProblems`.
 *
 * Not modelled, and named so: the gradient VitePress lays over the bottom of a long excerpt to say
 * "truncated" fades the last line on purpose, and a background image is not a colour.
 *
 * KNOWN LIMITATION: "rendered" means the element's own box — a non-zero size and
 * `checkVisibility()`. Clipping by an ancestor is not checked: a `.results` list collapsed to 0px
 * height with `overflow: hidden` hides every result, and this pass still counts the excerpts inside
 * it as measured. It checks element boxes, not what an ancestor's overflow leaves on screen.
 *
 * `readSides` is `readBorderSides`, passed in by source because this function runs in the page and
 * cannot reach the module; the self-test runs the same function on a fixture style.
 */
export const collectSearchDialogSamples = (rootSelector, readSides) => {
  const root = document.querySelector(rootSelector)
  if (!root) return { samples: [], missing: rootSelector }
  const layersOf = (element) => {
    const chain = []
    for (let el = element; el; el = el.parentElement) chain.unshift(el)
    return chain.map((el) => {
      const style = getComputedStyle(el)
      return { background: style.backgroundColor, opacity: style.opacity }
    })
  }
  const name = (el) =>
    el.tagName.toLowerCase() + [...el.classList].slice(0, 2).map((c) => `.${c}`).join('')
  const whereIs = (el) => {
    const parts = []
    for (let e = el; e && e !== root; e = e.parentElement) parts.unshift(name(e))
    return parts.slice(-3).join(' > ')
  }
  const rendered = (el) => {
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.height > 0 && el.checkVisibility({ visibilityProperty: true })
  }

  const measured = {
    fadedExcerptTexts: 0,
    selectedTexts: 0,
    selectedRendered: false,
    searchInputRendered: false,
    searchInputFocused: false,
    focusedFieldRendered: false,
  }
  const folded = new Map()
  const addText = (el, text) => {
    if (el.closest('.result:not(.selected) .excerpt')) measured.fadedExcerptTexts += 1
    if (el.closest('.result.selected')) measured.selectedTexts += 1
    const style = getComputedStyle(el)
    const sample = {
      kind: 'text',
      text: text.slice(0, 40),
      where: whereIs(el),
      colour: style.color,
      fontSize: parseFloat(style.fontSize),
      fontWeight: Number(style.fontWeight),
      layers: layersOf(el),
    }
    const key = JSON.stringify([sample.colour, sample.fontSize, sample.fontWeight, sample.layers])
    const seen = folded.get(key)
    if (seen) seen.count += 1
    else folded.set(key, { ...sample, count: 1 })
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.replace(/\s+/gu, ' ').trim()
    if (text && node.parentElement && rendered(node.parentElement)) addText(node.parentElement, text)
  }
  const input = root.querySelector('.search-bar input')
  measured.searchInputRendered = Boolean(input) && rendered(input)
  // The input itself, not the form: `:focus-within` on the form also holds while a button beside
  // the input — the layout toggle, the clear button — has focus.
  measured.searchInputFocused = Boolean(input) && document.activeElement === input
  if (input && input.value.trim() && measured.searchInputRendered) addText(input, input.value.trim())

  const sidesOf = (el) => readSides(getComputedStyle(el))
  const boundaries = []
  const selected = root.querySelector('.result.selected')
  if (selected && rendered(selected)) {
    measured.selectedRendered = true
    boundaries.push({
      kind: 'boundary',
      what: 'the selected result\'s border',
      sides: sidesOf(selected),
      layers: layersOf(selected),
      against: [
        { what: 'the result inside it', layers: layersOf(selected) },
        { what: 'the list outside it', layers: layersOf(selected.parentElement) },
      ],
    })
  }
  const field = root.querySelector('.search-bar')
  if (field && measured.searchInputFocused && measured.searchInputRendered && rendered(field)) {
    measured.focusedFieldRendered = true
    boundaries.push({
      kind: 'boundary',
      what: 'the focused search field\'s border',
      sides: sidesOf(field),
      layers: layersOf(field),
      against: [
        { what: 'the field inside it', layers: layersOf(field) },
        { what: 'the dialog outside it', layers: layersOf(field.parentElement) },
      ],
    })
  }
  return { samples: [...folded.values(), ...boundaries], measured }
}

/**
 * How many sessions run at once. Measured on 25.09.2026, when every render was its own navigation
 * and the run was dominated by `networkidle` and fixed pauses rather than by CPU: over the
 * 198-navigation gate on a 32-thread machine, 67 s at four workers, 48 s at six, 38–39 s at eight,
 * 31 s at twelve, and at eight under two cores on average, which leaves headroom on a small CI
 * runner. Twelve bought eight more seconds for half again the peak load, so eight it is — and it has
 * stayed eight since the waits became state-based and the widths of a page share a load, because a
 * smaller, CPU-bound run gains less from more workers, not more. `--concurrency 1` runs the same
 * plan sequentially, which is how a parallel result is compared against a sequential one.
 */
export const DEFAULT_CONCURRENCY = 8
const MAX_CONCURRENCY = 16

/**
 * Teardown bounds. After a failure the browser is closed first, which makes every in-flight
 * Playwright call reject promptly; the pool then waits for those tasks to settle before the server
 * goes. Each wait is bounded, because a teardown that can itself hang is the defect being fixed.
 */
const BROWSER_CLOSE_TIMEOUT_MS = 10_000
const IN_FLIGHT_SETTLE_TIMEOUT_MS = 10_000

/**
 * The teardown probe: a child process that runs real tasks against dist/ and has one of them throw
 * after the browser and the server are both up. It must end by itself, non-zero, for the injected
 * reason. Measured at 2.6 s on the machine above; the deadline is more than ten times that, so a
 * slow CI runner does not read as a hang, and it still ends a hung probe instead of waiting on CI.
 */
export const TEARDOWN_DEADLINE_MS = 30_000
export const TEARDOWN_PROBE_MARKER = 'layout teardown probe: injected failure'
const PROBE_CONCURRENCY = 2
/** The unit whose completion throws. With two workers, the third unit is in flight at that moment. */
const PROBE_FAIL_AFTER = 2

/**
 * Above this many distinct colours, a text-node crop is read as carrying a legible label rather
 * than a flat fill. A legible label's anti-aliased edges alone produce dozens; a label lost to
 * Chromium's forced-colours backplate is not perfectly flat either, because hinting leaks a thin
 * halo where the plate does not quite cover an ascender. Measured in this repository before and
 * after the fix in tokens.css: the header CTA's label read 3 (RU) and 2 (EN) while lost, 241 and
 * 221 once repaired, and legible labels elsewhere on the same page read 248–408. The floor sits
 * with margin on both sides of that gap. Same number, and the same method, as the site's
 * `e2e/support/glyphVisibility.ts` — kept as an independent copy because neither repository may
 * import the other.
 */
export const READABLE_LABEL_COLOUR_FLOOR = 15

/**
 * What the forced-colours pass samples, and why each one is here.
 *
 * The mode remaps this theme's palette onto system colours, and that is silently lossy in one
 * direction: a control filled with `--color-accent` and inked with `--color-text-on-accent` resolves
 * to `background: CanvasText; color: Canvas` in the dark theme — and `Canvas` is also the colour
 * Chromium paints the backplate behind every glyph, so the label is painted onto a plate of its own
 * colour and disappears. `getComputedStyle` reports two different, individually fine-looking
 * values for that (21:1 on paper), which is why nothing short of decoded pixels can see it.
 *
 * The second entry is a control in the strict sense: it is a plain label on the page surface that
 * has never been filled, so it must stay legible in every mode. It is here so that a measurement
 * which has quietly started reading the wrong thing — an empty crop, a raster the emulation never
 * reached — fails as well, instead of reporting the whole pass green.
 */
const FORCED_COLORS_TARGETS = [
  { selector: '.VPNavBarMenu .VPNavBarMenuLink', what: 'header workspace CTA (accent fill)' },
  {
    selector: '.VPSidebarItem.is-active > .item > .link .text',
    what: 'sidebar current page (control: never filled)',
  },
]

/**
 * Which sampled labels read as lost to the backplate.
 *
 * Split out from the browser work so the self-test can exercise the decision without one — the
 * same reason every other decision in this file is a pure function.
 */
export const lostLabels = (samples, floor = READABLE_LABEL_COLOUR_FLOOR) =>
  samples.filter(({ colours }) => colours < floor)

/**
 * The masked glyphs the forced-colours pass reads, one per kind of mark VitePress draws as
 * `mask-image` over `background-color`, with the system ink each is meant to carry. Forced colours
 * rewrites that background to `Canvas`, which is the page, so an unrepaired glyph computes to the
 * page's own colour and is invisible (prose.css, "masked glyphs in forced colours"). Unlike the
 * label defect above, the DOM does answer this one truthfully: `getComputedStyle` reports the
 * `Canvas` fill, so it is read as computed style and no pixels are needed.
 *
 * `pseudo` names a pseudo-element when the glyph is one. Each entry must be found, visible, or the
 * pass fails — a selector that stopped matching must not shrink the sweep silently.
 */
export const FORCED_COLORS_GLYPHS = [
  { selector: '.DocSearch-Button .DocSearch-Search-Icon', ink: 'CanvasText', what: 'search lens' },
  { selector: '.VPSwitchAppearance .vpi-sun', theme: 'light', ink: 'CanvasText', what: 'theme switch sun' },
  { selector: '.VPSwitchAppearance .vpi-moon', theme: 'dark', ink: 'CanvasText', what: 'theme switch moon' },
  { selector: '.VPNavBarMenu .VPNavBarMenuLink', pseudo: '::after', ink: 'LinkText', what: 'header CTA arrow' },
  // No page here links out from its prose, so there is nothing to read; `probeIn` makes one in that
  // container for the read and removes it. It is the real rule being measured, not a copy of it: the
  // probe matches VitePress's own `.vp-doc a[href*='://']` selector.
  { selector: '.vp-doc a[data-glyph-probe]', probeIn: '.vp-doc', pseudo: '::after', ink: 'LinkText', what: 'prose external-link arrow' },
]

/**
 * Which sampled glyphs are not painted visibly in the ink they were meant to carry. `inks` maps a
 * system colour keyword to the rgb the engine resolved it to in this run, read from probe elements
 * rather than written down, because the resolution is the engine's. A glyph with a missing mask,
 * zero opacity, empty box, or wrong ink fails here.
 */
export const wrongGlyphInks = (samples, inks) =>
  samples.filter(({ ink, fill, opacity = 1, mask = 'url(x)', box = true }) =>
    !box || !(opacity > 0) || !mask || mask === 'none' || fill !== inks[ink],
  )

/**
 * `--vp-nav-height` as VitePress reads it, against the bar it sizes and the token tier it must track.
 * VPLocalNav and VPLocalNavOutlineDropdown call `parseInt(getPropertyValue('--vp-nav-height'))`, and
 * an unregistered custom property returns its text, so a `calc(…)` parses to NaN and the outline
 * dropdown's `--vp-vh` becomes `NaNpx`. The value must be an integer in pixels, match a rendered bar,
 * and match the independent `calc(var(--control-height-xl) + var(--spacing-xs))` probe so a stale
 * responsive tier cannot hide behind a bar sized from the same stale token.
 */
export const navHeightProblem = ({ raw, rendered, expected }) => {
  const text = String(raw).trim()
  if (!/^\d+px$/.test(text)) {
    return `--vp-nav-height is "${text}", not whole pixels: VitePress parseInt()s it, so it would read ${parseInt(text, 10)} and set --vp-vh to NaNpx`
  }
  const declared = parseInt(text, 10)
  if (typeof rendered !== 'number' || !Number.isFinite(rendered) || rendered <= 0) {
    return `--vp-nav-height is ${text} but .VPNavBar has no rendered height (${rendered})`
  }
  if (Math.round(rendered) !== declared) {
    return `--vp-nav-height is ${text} but the header renders ${Math.round(rendered)}px tall`
  }
  if (typeof expected === 'number' && Number.isFinite(expected) && Math.round(expected) !== declared) {
    return `--vp-nav-height is ${text} but the token tier calc(var(--control-height-xl) + var(--spacing-xs)) measures ${Math.round(expected)}px`
  }
  return null
}

/**
 * Distinct RGBA colours in an element's own text crop, read back from composited pixels.
 *
 * The only helper in this file that needs a browser, which is why `lostLabels` above is separate:
 * the decision is testable in the fast loop and the capture is not. `Locator.screenshot()` goes
 * into a same-page `<canvas>` via `drawImage`/`getImageData`, so what gets counted is what was
 * actually painted rather than any DOM property.
 *
 * Two details are load-bearing rather than cosmetic, both learned the hard way in the site
 * repository and re-checked here:
 *
 *  - **`scale: 'css'`.** `Range.getBoundingClientRect()` is in CSS pixels and a locator screenshot
 *    defaults to device pixels. Any deviceScaleFactor above 1 then crops to the label's top-left
 *    corner and reads a flat fill on a control that is perfectly fine.
 *  - **Crop to the text, not to the box.** The control this exists for pairs its label with a
 *    `currentColor` mask icon in the same element. An icon is not text, the backplate never reaches
 *    it, and it kept rendering while the label was gone — so a whole-button sample cannot tell "the
 *    label survived" from "only the arrow did".
 *
 * A degenerate crop throws instead of returning a number: a zero-width text node — VitePress's
 * `.header-anchor` is one, it holds a zero-width space — would otherwise read as one flat colour
 * and be reported as a broken label that is not there.
 */
const countLabelColours = async (page, locator) => {
  const screenshot = await locator.screenshot({ scale: 'css' })
  const source = `data:image/png;base64,${screenshot.toString('base64')}`

  const crop = await locator.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        (node.textContent ?? '').trim().length > 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    })
    const textNode = walker.nextNode()
    if (textNode === null) throw new Error('has no non-whitespace text node to crop to')

    const range = document.createRange()
    range.selectNodeContents(textNode)
    const textBox = range.getBoundingClientRect()
    const elementBox = element.getBoundingClientRect()
    const styles = getComputedStyle(element)

    // Relative to the element's own top-left, which is where the screenshot's pixel grid starts.
    return {
      x: textBox.left - elementBox.left,
      y: textBox.top - elementBox.top,
      width: textBox.width,
      height: textBox.height,
      text: (textNode.textContent ?? '').trim().slice(0, 40),
      background: styles.backgroundColor,
      colour: styles.color,
    }
  })

  if (crop.width < 4 || crop.height < 4) {
    throw new Error(`text crop is ${Math.round(crop.width)}x${Math.round(crop.height)}px, too small to measure`)
  }

  const colours = await page.evaluate(
    async ({ src, box }) => {
      const image = new Image()
      await new Promise((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('failed to decode element screenshot'))
        image.src = src
      })

      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (context === null) throw new Error('2d canvas context is unavailable')
      context.drawImage(image, 0, 0)

      // Clamped to the decoded image: a mismatch between the CSS rect and the screenshot's own
      // pixel grid must shrink the crop rather than read past the buffer.
      const x = Math.max(0, Math.round(box.x))
      const y = Math.max(0, Math.round(box.y))
      const width = Math.max(1, Math.min(Math.round(box.width), canvas.width - x))
      const height = Math.max(1, Math.min(Math.round(box.height), canvas.height - y))

      const { data } = context.getImageData(x, y, width, height)
      const seen = new Set()
      for (let i = 0; i < data.length; i += 4) {
        seen.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`)
      }
      return seen.size
    },
    { src: source, box: crop },
  )

  return { colours, text: crop.text, background: crop.background, colour: crop.colour }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
}

/** GitHub Pages' static resolution, as relative paths, in the order it tries. */
export const candidatePaths = (urlPath) => {
  const rel = decodeURIComponent(urlPath.split('?')[0]).replace(/^\/+/, '')
  return urlPath.endsWith('/') ? [join(rel, 'index.html')] : [rel, `${rel}.html`, join(rel, 'index.html')]
}

const resolveFile = (dist, urlPath) =>
  candidatePaths(urlPath)
    .map((candidate) => join(dist, candidate))
    .find((candidate) => existsSync(candidate) && statSync(candidate).isFile())

/** Every URL curated above must be a page pages.ts actually produces. */
export const assertGatePagesExist = (gatePages, knownUrls) => {
  const unknown = gatePages.map(({ url }) => url).filter((url) => !knownUrls.includes(url))
  if (unknown.length) {
    throw new Error(
      `GATE_PAGES names ${unknown.length} URL(s) that pages.ts does not produce: ${unknown.join(', ')}\n` +
      '    the server would answer 404 and the page would still be reported as checked',
    )
  }
  return gatePages.length
}

const rendersAtDepth = (depth) => THEMES.reduce((sum, theme) => sum + depth.widths[theme].length, 0)

/**
 * How many renders a run performs — one page, in one theme, at one width — by arithmetic over the
 * selection. A render is not a page load: the widths of a page share one (see `planUnits`), and
 * this counts what is MEASURED.
 *
 * Deliberately a second derivation next to `planTasks`, which enumerates them: the run refuses to
 * start when the two disagree, and fails when the number of renders that actually COMPLETED
 * differs from this. Counted rather than inferred, because an old success line reported 80 while
 * the script did 81 — the reduced-motion pass was never added to the tally.
 */
export const plannedRenders = ({ pages, withReducedMotion, withForcedColors, withSearchDialog, withFocusRing }) =>
  pages.reduce((sum, page) => sum + rendersAtDepth(page.depth), 0) +
  (withReducedMotion ? 1 : 0) +
  (withForcedColors ? FORCED_COLORS_THEMES.length : 0) +
  (withSearchDialog ? SEARCH_DIALOG_THEMES.length : 0) +
  (withFocusRing ? FOCUS_RING_THEMES.length * FOCUS_RING_WIDTHS.length : 0)

/**
 * The run, as an ordered list of renders. The order is page, then theme, then width, then the
 * fixed passes — and it is the order findings print in, whatever order the pool finishes them.
 */
export const planTasks = ({ pages, withReducedMotion, withForcedColors, withSearchDialog, withFocusRing }) => {
  const tasks = []
  for (const { url, label, depth } of pages) {
    for (const theme of THEMES) {
      for (const width of depth.widths[theme]) {
        tasks.push({ kind: 'layout', url, label, theme, width, axe: AXE_WIDTHS.has(width) })
      }
    }
  }
  if (withReducedMotion) tasks.push({ kind: 'reduced-motion', url: REDUCED_MOTION_URL })
  if (withForcedColors) {
    for (const theme of FORCED_COLORS_THEMES) {
      tasks.push({ kind: 'forced-colors', url: FORCED_COLORS_URL, theme, width: FORCED_COLORS_WIDTH })
    }
  }
  if (withSearchDialog) {
    for (const theme of SEARCH_DIALOG_THEMES) {
      tasks.push({ kind: 'search-dialog', url: SEARCH_DIALOG_URL, theme, width: SEARCH_DIALOG_WIDTH })
    }
  }
  if (withFocusRing) {
    for (const theme of FOCUS_RING_THEMES) {
      for (const width of FOCUS_RING_WIDTHS) {
        tasks.push({ kind: 'focus-ring', url: FOCUS_RING_URL, theme, width })
      }
    }
  }
  return tasks
}

/**
 * What one pool slot runs: the renders of one page in one theme that share a browser context, or
 * one fixed pass. `entries` keep each render's index in the plan, so results go back where they
 * belong whatever order the pool finishes in. Renders join a session only when they are the same
 * page in the same theme — a different page or palette is a different context.
 */
export const planUnits = (tasks) => {
  const units = []
  const sessions = new Map()
  tasks.forEach((task, index) => {
    if (task.kind !== 'layout') {
      units.push({ kind: task.kind, entries: [{ task, index }] })
      return
    }
    const key = `${task.url}\u0000${task.theme}`
    let unit = sessions.get(key)
    if (!unit) {
      unit = { kind: 'layout-session', entries: [] }
      sessions.set(key, unit)
      units.push(unit)
    }
    unit.entries.push({ task, index })
  })
  return units
}

/** The unit results, which come back in unit order, put back in plan order. Pure. */
export const resultsInPlanOrder = (units, unitResults, taskCount) => {
  const results = new Array(taskCount)
  units.forEach((unit, position) => {
    unit.entries.forEach(({ index }, offset) => {
      results[index] = unitResults[position]?.[offset]
    })
  })
  return results
}

/**
 * Four real renders, none of them running axe, each in a session of its own — the pool must be
 * mid-run when one of them fails, and renders that shared a session would be one slot.
 */
export const planProbeTasks = () =>
  [['/', 'dark'], ['/', 'light'], ['/ru/', 'dark'], ['/ru/', 'light']].map(([url, theme]) => ({
    kind: 'layout',
    url,
    label: 'teardown probe',
    theme,
    width: 480,
    axe: false,
  }))

/**
 * Which pages this invocation renders, and why.
 *
 * `--page` names a URL or a docs path directly; a value that is not a page is
 * a typo and stops the run. `--changed` takes whatever a diff produced, and a
 * path that is not a page markdown file is not localised to one URL — a theme
 * token or a script can change every page — so the run escalates to the full
 * gate and says why. Narrowing is only ever safe in the direction of doing
 * more work.
 */
export const parseSelection = (argv, gatePages, allPageUrls = ALL_PAGE_URLS) => {
  const wanted = []
  const escalations = []
  let sawSelector = false

  const take = (flag, values) => {
    if (values.length === 0) throw new Error(`${flag} needs at least one page or path`)
    for (const value of values) {
      const url = urlForPath(value)
      if (url !== null) {
        if (!wanted.includes(url)) wanted.push(url)
        continue
      }
      if (flag === PAGE_FLAG) {
        throw new Error(
          `${PAGE_FLAG} ${value} is not a page.\n` +
          '    give a URL (/ru/glossary/) or a source path (docs/ru/glossary.md)',
        )
      }
      escalations.push(value)
    }
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === ALL_FLAG) { sawSelector = true; continue }
    if (arg !== PAGE_FLAG && arg !== CHANGED_FLAG) continue
    sawSelector = true
    const values = []
    while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) values.push(argv[++i])
    take(arg, values)
  }

  const labelled = new Map(gatePages.map(({ url, label }) => [url, label]))
  const full = {
    mode: 'gate',
    // Every URL pages.ts produces, in its order: the layout types at full depth, the rest swept.
    pages: allPageUrls.map((url) =>
      labelled.has(url)
        ? { url, label: labelled.get(url), depth: FULL_DEPTH }
        : { url, label: SWEPT_LABEL, depth: SWEEP_DEPTH },
    ),
    withReducedMotion: true,
    withForcedColors: true,
    withSearchDialog: true,
    withFocusRing: true,
    escalations,
  }
  if (!sawSelector || argv.includes(ALL_FLAG)) return full
  if (escalations.length) return { ...full, mode: 'escalated' }
  if (wanted.length === 0) return full

  return {
    mode: 'targeted',
    pages: wanted.map((url) => ({ url, label: labelled.get(url) ?? 'targeted page', depth: FULL_DEPTH })),
    withReducedMotion: false,
    withForcedColors: false,
    withSearchDialog: false,
    withFocusRing: false,
    escalations,
  }
}

/** `--concurrency <n>`: how many sessions run at once. Absent means the measured default. */
export const parseConcurrency = (argv) => {
  const at = argv.indexOf(CONCURRENCY_FLAG)
  if (at === -1) return DEFAULT_CONCURRENCY
  const raw = argv[at + 1]
  const value = Number(raw)
  if (raw === undefined || !/^\d+$/.test(raw) || value < 1 || value > MAX_CONCURRENCY) {
    throw new Error(`${CONCURRENCY_FLAG} needs a whole number from 1 to ${MAX_CONCURRENCY}, got ${raw ?? 'nothing'}`)
  }
  return value
}

const describeDepth = ({ widths }) => THEMES.map((theme) => `${theme} ${widths[theme].join('/')}`).join(', ')

/** The lines a run prints about what it did NOT do. Never empty. */
export const notCoveredLines = (selection, { gatePages, allPageUrls }) => {
  const rendered = new Set(selection.pages.map((page) => page.url))
  const uncovered = allPageUrls.filter((url) => !rendered.has(url))
  const swept = selection.pages.filter((page) => page.depth === SWEEP_DEPTH)
  const lines = []

  if (selection.mode === 'targeted') {
    const onGate = selection.pages.filter((p) => gatePages.some((g) => g.url === p.url)).length
    lines.push(
      `${selection.pages.length} page(s) checked, ${onGate} of the ${gatePages.length} gate pages — ` +
        'a targeted run is NOT the gate. Run `npm run build` before reporting anything as done.',
    )
    lines.push(
      'NOT covered by a targeted run: the prefers-reduced-motion pass — it is a fixed extra pass on ' +
        `${REDUCED_MOTION_URL}, structurally outside the per-page loop. Both themes ARE covered: the ` +
        'theme loop runs inside the page loop, so a narrower page set keeps dark and light.',
    )
    lines.push(
      'NOT covered by a targeted run: the forced-colors pass — also a fixed extra pass on ' +
        `${FORCED_COLORS_URL}, and the only check here that reads decoded pixels rather than ` +
        'computed style. A theme change is not a page change, so it escalates to the gate anyway.',
    )
    lines.push(
      'NOT covered by a targeted run: the search-dialog pass — a fixed extra pass on ' +
        `${SEARCH_DIALOG_URL} that opens local search and measures every text in it composited ` +
        'through opacity, which neither axe nor check:contrast can see.',
    )
    lines.push(
      'NOT covered by a targeted run: the focus-ring pass — a fixed extra pass on ' +
        `${FOCUS_RING_URL} that Tabs through the header and reads the ring each control really draws, ` +
        'which no other check here does by keyboard.',
    )
  }
  if (selection.mode === 'escalated') {
    lines.push(
      `escalated to the full gate: ${selection.escalations.join(', ')} ` +
        'is not page markdown, so its effect is not localised to one URL.',
    )
  }
  if (swept.length) {
    const skippedDark = FULL_DEPTH.widths.dark.filter((width) => !SWEEP_DEPTH.widths.dark.includes(width))
    lines.push(
      `NOT at full depth: ${swept.length} of the ${allPageUrls.length} page URLs are swept at ` +
        `${describeDepth(SWEEP_DEPTH)} — never at dark ${skippedDark.join('/')}. Full depth is kept ` +
        `for the ${selection.pages.length - swept.length} layout types; DEPLOY.md records the matrix.`,
    )
  }
  if (uncovered.length) {
    lines.push(
      `NOT covered: ${uncovered.length} of the ${allPageUrls.length} page URLs this site serves. ` +
        'Only the gate renders all of them — DEPLOY.md records the gap.',
    )
  }
  return lines
}

/**
 * Runs `work` over `items` with at most `concurrency` in flight, and resolves with the results in
 * ITEM order — never completion order, which is what keeps the printed findings deterministic.
 *
 * On the first rejection it stops handing out work and rejects at once with that error, without
 * waiting for tasks already running: those may be blocked on a browser that only the caller can
 * close. `inFlight` is the caller's view of them, so it can close the browser and then wait for them
 * to settle before tearing the server down. Every task's rejection is handled here, so a task that
 * fails after the pool has already rejected is never an unhandled rejection.
 */
export const runPool = (items, concurrency, work, inFlight = new Set()) =>
  new Promise((resolvePool, rejectPool) => {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      rejectPool(new Error(`concurrency must be a positive integer, got ${concurrency}`))
      return
    }
    const results = new Array(items.length)
    let next = 0
    let settled = 0
    let failed = false

    const schedule = () => {
      if (failed) return
      if (settled === items.length) {
        resolvePool(results)
        return
      }
      while (inFlight.size < concurrency && next < items.length) {
        const index = next++
        const running = Promise.resolve().then(() => work(items[index], index))
        inFlight.add(running)
        running.then(
          (value) => {
            inFlight.delete(running)
            results[index] = value
            settled++
            schedule()
          },
          (error) => {
            inFlight.delete(running)
            if (failed) return
            failed = true
            rejectPool(error)
          },
        )
      }
    }
    schedule()
  })

/** Resolves `true` when `promise` settles within `ms`, `false` when it does not. Never rejects. */
const settlesWithin = (promise, ms) =>
  new Promise((done) => {
    const timer = setTimeout(() => done(false), ms)
    promise.then(
      () => { clearTimeout(timer); done(true) },
      () => { clearTimeout(timer); done(true) },
    )
  })

/**
 * What a finished teardown probe says about the gate, as a list of problems. Empty means the gate,
 * failing mid-run with a browser and a server up, ended by itself for the reason it was given.
 */
export const teardownProblems = ({ timedOut, code, signal, stderr }, deadlineMs = TEARDOWN_DEADLINE_MS) => {
  if (timedOut) {
    return [
      `still running ${deadlineMs / 1000} s after a failure was injected mid-run, so it was killed: ` +
        'a throw with the browser and the server up leaves something alive, and the real gate ' +
        'would hang in CI instead of failing',
    ]
  }
  const problems = []
  if (signal) problems.push(`ended by ${signal} rather than exiting on its own`)
  else if (code === 0) problems.push('exited 0 after an injected failure: a broken run would be reported green')
  if (!stderr.includes(TEARDOWN_PROBE_MARKER)) {
    const firstLine = stderr.trim().split('\n')[0] || 'nothing on stderr'
    problems.push(`did not fail for the injected reason, so the probe proved nothing — it said: ${firstLine}`)
  }
  return problems
}

/** How the CLI entry reports a fatal error, shared with the probe so both leave by the same path. */
export const reportFatal = (error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}

const where = (task) => {
  if (task.kind === 'reduced-motion') return 'prefers-reduced-motion: reduce'
  if (task.kind === 'forced-colors') {
    return `forced-colors: active, ${task.theme} theme, ${task.width}px ${task.url}`
  }
  if (task.kind === 'search-dialog') {
    return `search dialog open, ${task.theme} theme, ${task.width}px ${task.url}`
  }
  if (task.kind === 'focus-ring') {
    return `keyboard focus through the header, ${task.theme} theme, ${task.width}px ${task.url}`
  }
  return `${task.theme} ${task.width}px ${task.url}  (${task.label})`
}

const themeInitScript = (theme) =>
  `try { localStorage.setItem('vitepress-theme-appearance', '${theme}') } catch {}`

/**
 * Readiness, judged from what the page reports rather than from a clock. `state` is what
 * `waitUntilReady` read in the page; the answer is why the page is not ready to be measured, or
 * null. Self-contained, because the page runs it to know when to stop waiting and the verdict
 * reads the same words afterwards.
 *
 * Ready means: the app has taken over the server-rendered markup (Vue records the mounted app on
 * its root element, which is the earliest point at which a click on the search button or the
 * hamburger does anything), the web fonts have loaded, no CSS transition or animation is still
 * running, and the viewport is the width the render asked for. The transitions are the ones this
 * used to wait out with `networkidle` and a fixed pause — VitePress cross-fades colours over
 * about half a second after first paint, and a colour read mid-fade is neither of its two values.
 * An animation that never ends is not waited for, because it can never be at rest.
 */
export const unreadyReason = (state, width) => {
  if (!state.mounted) return 'the app has not mounted over the server-rendered page'
  if (state.fontsLoading) return 'web fonts are still loading'
  if (state.running.length > 0) return `still animating: ${state.running.join(', ')}`
  if (state.width !== width) return `the viewport is ${state.width}px wide, not ${width}px`
  return null
}

/**
 * Runs in the page: waits a frame at a time until `reason` (unreadyReason, handed in by source)
 * finds nothing to wait for, then two more frames so resize handlers and Vue's flush have run.
 * Resolves with the last state and the reason it was still not ready, or null. Bounded, and it
 * never rejects: the caller decides that a page that never settles is a finding.
 */
export const waitInPageUntilReady = async (width, timeoutMs, reason) => {
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
  const read = () => ({
    mounted: Boolean(document.querySelector('#app')?.__vue_app__),
    fontsLoading: document.fonts.status === 'loading',
    // Only animations that END: an infinite one (a spinner) never settles, and waiting for it would
    // turn a legitimate design into a gate that cannot finish.
    running: document
      .getAnimations()
      .filter((animation) => animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .slice(0, 3)
      .map((animation) => `${animation.transitionProperty ?? animation.animationName ?? 'animation'} on ${animation.effect?.target?.tagName?.toLowerCase() ?? 'unknown'}`),
    width: innerWidth,
  })
  const started = performance.now()
  let state = read()
  while (reason(state, width) && performance.now() - started < timeoutMs) {
    await frame()
    state = read()
  }
  await frame()
  await frame()
  return { state, why: reason(read(), width) }
}

/** How long a page gets to become ready. Generous: a ready page takes tens of milliseconds. */
const READY_TIMEOUT_MS = 10_000

/** Waits until the page is ready to be measured at `width`, or throws naming what it waited for. */
const waitUntilReady = async (page, width) => {
  const { why } = await page.evaluate(
    `(${waitInPageUntilReady})(${width}, ${READY_TIMEOUT_MS}, ${unreadyReason})`,
  )
  if (why) throw new Error(`the page was not ready to measure within ${READY_TIMEOUT_MS} ms: ${why}`)
}

/**
 * Which render of a session runs first. The widths below the hamburger breakpoint open the drawer
 * and leave the page changed, so they go last and the page is reloaded once for each of them
 * instead of once for every width. A hint, not a rule: whether a reload is needed is decided by
 * whether the drawer was opened, so a wrong guess here costs a load and never a verdict.
 */
export const sessionOrder = (tasks) => [
  ...tasks.filter((task) => task.width >= HAMBURGER_BELOW),
  ...tasks.filter((task) => task.width < HAMBURGER_BELOW),
]

/**
 * One render: sideways scroll, touch targets below the drawer breakpoint, axe at the extremes, and
 * console health — in that order, as before sessions. The order is load-bearing: the touch pass
 * opens the drawer, and axe at 390 reads the page with the drawer's contents rendered. Returns the
 * findings and whether the page was changed on the way, which is what decides the next load.
 */
const measureLayout = async (page, task, { axeSource, consoleProblems }) => {
  const { url, theme, width } = task
  const findings = []
  const fail = (message) => findings.push(message)
  let opened = false

  const applied = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  if (applied !== (theme === 'dark')) {
    fail(`theme not applied before measuring (html.dark=${applied})`)
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (overflow > 0) {
    const culprits = await page.evaluate((vw) =>
      [...document.querySelectorAll('body *')]
        .filter((el) => el.getBoundingClientRect().right > vw + 1)
        .slice(0, 3)
        .map((el) => {
          const cls = (el.className || '').toString().trim().split(/\s+/).slice(0, 2).join('.')
          return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`
        }), width)
    fail(`page scrolls sideways by ${overflow}px — widest: ${culprits.join(', ') || 'unknown'}`)
  }

  const navHeight = await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;height:calc(var(--control-height-xl) + var(--spacing-xs))'
    document.body.appendChild(probe)
    const expected = probe.getBoundingClientRect().height
    probe.remove()
    return {
      raw: getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height'),
      rendered: document.querySelector('.VPNavBar')?.getBoundingClientRect().height,
      expected,
    }
  })
  const navProblem = navHeightProblem(navHeight)
  if (navProblem) fail(navProblem)

  if (width < DRAWER_BELOW) {
    // The drawer is a touch context whatever the pointer reports. Where the header does not show
    // the hamburger (768 up), the local-nav button covers it and there is nothing to open.
    const opener = page.locator('.VPNavBarHamburger').first()
    if (await opener.isVisible()) {
      opened = true
      try {
        await opener.click({ timeout: 2500 })
        await page.waitForFunction(
          () => document.querySelector('.VPNavBarHamburger')?.getAttribute('aria-expanded') === 'true',
          undefined,
          { timeout: READY_TIMEOUT_MS },
        )
        await waitUntilReady(page, width)
      } catch (error) {
        fail(`the visible hamburger did not open the drawer: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
      }
    }
    const small = await page.evaluate((min) => {
      const visible = (el) =>
        el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== 'hidden'
      return [
        ...document.querySelectorAll(
          '.VPSidebarItem.is-link > .item > .link, .lang-toggle, .VPSocialLink, .VPNavBarMenu .VPNavBarMenuLink, ' +
            '.VPNavBarSearch .DocSearch-Button, .VPSwitch, .vp-doc button.copy',
        ),
      ]
        .filter(visible)
        .map((el) => ({
          what: (el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || el.className).toString().trim().slice(0, 28),
          h: Math.round(el.getBoundingClientRect().height),
          w: Math.round(el.getBoundingClientRect().width),
        }))
        .filter((x) => x.h < min || x.w < min)
    }, MIN_TOUCH_TARGET)
    if (small.length) {
      const shown = small.slice(0, 3).map((s) => `"${s.what}" ${s.w}×${s.h}px`).join(', ')
      fail(`${small.length} touch target(s) under ${MIN_TOUCH_TARGET}px: ${shown}`)
    }
    if (opened) await page.keyboard.press('Escape').catch(() => {})
  }

  if (task.axe) {
    // A reused page keeps the script it was given at the other axe width.
    if (!(await page.evaluate(() => typeof window.axe !== 'undefined'))) {
      await page.addScriptTag({ content: axeSource })
    }
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        n: v.nodes.length,
        target: v.nodes[0]?.target?.join(' ')?.slice(0, 70),
      }))
    })
    for (const v of violations) {
      fail(`axe ${v.id} [${v.impact}] x${v.n} — ${v.target}`)
    }
  }

  // What the page announces does not depend on the palette, and the two axe widths render both the
  // narrow header (hamburger) and the wide one (menu, flyout), so one theme at those two widths sees
  // every heading, every chrome label and the header's and footer's place names on every page.
  if (task.axe && theme === 'dark') {
    const anchors = await page.evaluate(`(${collectHeadingAnchors})()`)
    for (const problem of headingAnchorProblems(anchors, { article: isArticle(url) })) fail(problem)
    const labels = await page.evaluate(`(${collectSpokenLabels})(${JSON.stringify('body')})`)
    for (const problem of untranslatedLabelProblems(labels)) fail(problem)
    const owed = await page.evaluate(`(${collectLabelContract})(${JSON.stringify(PAGE_LABEL_CONTRACT)})`)
    for (const problem of labelContractProblems(owed, PAGE_LABEL_CONTRACT, { article: isArticle(url) })) fail(problem)
    const locale = routeLocale(url)
    const chrome = await page.evaluate(`(${collectChromeText})(${JSON.stringify(PLACE_URLS[locale])})`)
    for (const problem of chromePlaceNameProblems(chrome, { article: isArticle(url), locale })) fail(problem)
  }

  // Whatever the console collected since the previous render belongs to this one.
  for (const problem of consoleProblems.splice(0)) fail(problem)
  return { findings, opened }
}

/**
 * One page in one theme at every width the plan lists for it: one context, one page, stepped
 * through the widths. `entries` are `{ task, index }` in plan order and the results come back in
 * that order, whatever order the widths ran in.
 *
 * The page is loaded again before a width when the previous one left it changed (the drawer was
 * opened). The first width is a cold load at that width: the viewport is set before the page
 * exists. Every wait is for a state the page reports — loaded, mounted, fonts, animations done,
 * the viewport the render asked for — and none is a clock.
 */
const runLayoutSession = async (entries, { browser, base, axeSource }) => {
  const { url, theme } = entries[0].task
  const ordered = sessionOrder(entries.map(({ task }) => task)).map((task) => entries.find((entry) => entry.task === task))
  const results = new Array(entries.length)

  const context = await browser.newContext({
    colorScheme: theme,
    viewport: { width: ordered[0].task.width, height: VIEWPORT_HEIGHT },
  })
  try {
    // Stamp the preference before first paint so nothing is measured mid
    // transition — VitePress cross-fades colours over 0.5s.
    await context.addInitScript(themeInitScript(theme))
    const page = await context.newPage()

    const consoleProblems = []
    page.on('pageerror', (e) => consoleProblems.push(`page error: ${String(e).slice(0, 160)}`))
    page.on('console', (m) => {
      if (m.type() === 'error') consoleProblems.push(`console error: ${m.text().slice(0, 160)}`)
    })
    page.on('requestfailed', (r) => consoleProblems.push(`request failed: ${r.url().slice(0, 160)}`))

    let loaded = false
    let changed = false
    let width = ordered[0].task.width
    for (const entry of ordered) {
      const { task } = entry
      try {
        const reload = !loaded || changed
        if (task.width !== width) {
          await page.setViewportSize({ width: task.width, height: VIEWPORT_HEIGHT })
          width = task.width
        }
        if (reload) {
          await page.goto(`${base}${url}`, { waitUntil: 'load' })
          loaded = true
        }
        await waitUntilReady(page, task.width)
        const { findings, opened } = await measureLayout(page, task, { axeSource, consoleProblems })
        changed = opened
        results[entries.indexOf(entry)] = { findings, renders: 1, loads: reload ? 1 : 0 }
      } catch (error) {
        throw new Error(`${where(task)}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
      }
    }
    return results
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * VitePress already suppresses transitions under reduced motion, and base.css repeats the blanket,
 * so the baseline is covered twice over. What this catches is the regression that actually shipped
 * in the GitBook era: an author rule carrying `!important` outranks the blanket, and the sidebar
 * keeps animating for someone who asked it not to. Verified by adding exactly such a rule.
 *
 * It is a fixed extra pass on one URL, not a per-page check, which is exactly why a targeted run
 * cannot include it and has to declare that it did not.
 */
const runReducedMotionTask = async (task, { browser, base }) => {
  const findings = []
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: REDUCED_MOTION_VIEWPORT })
  try {
    const page = await context.newPage()
    await page.goto(`${base}${task.url}`, { waitUntil: 'load' })
    await waitUntilReady(page, REDUCED_MOTION_VIEWPORT.width)
    const animated = await page.evaluate(() =>
      ['.VPSidebar', '.VPNav', '.vp-doc a', '.VPSwitch', '.VPSwitch .check', '.VPSwitch [class^="vpi-"]']
        .map((selector) => {
          const el = document.querySelector(selector)
          if (!el) return null
          const seconds = getComputedStyle(el)
            .transitionDuration.split(',')
            .map((v) => parseFloat(v))
          return Math.max(...seconds) > 0.01 ? `${selector} ${getComputedStyle(el).transitionDuration}` : null
        })
        .filter(Boolean),
    )
    if (animated.length) findings.push(`still animating: ${animated.join('; ')}`)
    return { findings, renders: 1, loads: 1 }
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * Forced colours, read as pixels. Every other check in this file asks the DOM a question, and this
 * is the one defect class the DOM answers wrongly: Chromium paints an opaque `Canvas`-coloured
 * backplate behind text in this mode, so a control whose own text resolves to `Canvas` loses its
 * label while `background` and `color` still compute to two different, individually fine-looking
 * values. The fix in `theme/tokens.css` was found this way and cannot be protected any other way —
 * see FORCED_COLORS_TARGETS.
 *
 * Two fixed extra passes on one URL, one per theme, so a targeted run cannot include them and has
 * to declare that it did not.
 */
const runForcedColorsTask = async (task, { browser, base }) => {
  const { theme, width, url } = task
  const findings = []
  const fail = (message) => findings.push(message)

  const context = await browser.newContext({ colorScheme: theme, forcedColors: 'active' })
  try {
    await context.addInitScript(themeInitScript(theme))
    const page = await context.newPage()
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT })
    await page.goto(`${base}${url}`, { waitUntil: 'load' })
    // A cold context per task loads its fonts afresh; the glyphs have to be the real ones, and the
    // colours at rest, before anything counts them. Readiness waits for both.
    await waitUntilReady(page, width)

    // The emulation and the palette, asserted rather than assumed. A run that measured an
    // un-emulated raster would report every label legible and prove nothing, and that is a
    // failure mode this check hit while it was being written.
    const mode = await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.style.cssText = 'position:fixed;left:-9999px;background:Canvas;color:CanvasText'
      document.body.appendChild(probe)
      const styles = getComputedStyle(probe)
      const seen = {
        active: matchMedia('(forced-colors: active)').matches,
        dark: document.documentElement.classList.contains('dark'),
        canvas: styles.backgroundColor,
        canvasText: styles.color,
      }
      probe.style.color = 'LinkText'
      seen.linkText = getComputedStyle(probe).color
      probe.remove()
      return seen
    })
    if (!mode.active) {
      fail('forced-colors emulation is not active, so nothing below measures the mode')
    }
    if (mode.dark !== (theme === 'dark')) {
      fail(`theme not applied before measuring (html.dark=${mode.dark})`)
    }
    if (mode.canvas === mode.canvasText) {
      fail(`Canvas and CanvasText both resolved to ${mode.canvas} — no palette to measure against`)
    }

    const samples = []
    for (const { selector, what } of FORCED_COLORS_TARGETS) {
      const locator = page.locator(selector).first()
      // A selector that stopped matching must fail rather than shrink the pass silently — the
      // same reasoning as assertGatePagesExist.
      if ((await locator.count()) === 0 || !(await locator.isVisible().catch(() => false))) {
        fail(`${what} — ${selector} matched nothing visible, so it was NOT measured`)
        continue
      }
      try {
        samples.push({ what, selector, ...(await countLabelColours(page, locator)) })
      } catch (error) {
        fail(`${what} — ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    for (const lost of lostLabels(samples)) {
      fail(
        `${lost.what} label "${lost.text}" is invisible: ${lost.colours} distinct colour(s) in ` +
          `its own text crop, floor is ${READABLE_LABEL_COLOUR_FLOOR}. Computed style says ` +
          `background ${lost.background} on colour ${lost.colour}, which is the lie this check ` +
          'exists to catch — the glyphs are painted onto a backplate of their own colour.',
      )
    }

    // The masked glyphs: found, visible, masked, and painted in their own ink. A glyph a selector no
    // longer reaches fails here too, so the sweep cannot shrink without anyone being told.
    const glyphSamples = []
    for (const { selector, theme: glyphTheme, probeIn, pseudo, ink, what } of FORCED_COLORS_GLYPHS) {
      if (glyphTheme && glyphTheme !== theme) continue
      const measured = await page.evaluate(
        ({ selector: sel, probeIn: container, pseudo: after }) => {
          let probe = null
          if (container) {
            probe = document.createElement('a')
            probe.href = 'https://probe.invalid/'
            probe.textContent = 'probe'
            probe.setAttribute('data-glyph-probe', '')
            document.querySelector(container)?.appendChild(probe)
          }
          try {
            for (const el of document.querySelectorAll(sel)) {
              const rect = el.getBoundingClientRect()
              if (rect.width <= 0 || rect.height <= 0) continue
              const styles = getComputedStyle(el, after || null)
              if (after && (styles.content === 'none' || styles.display === 'none')) continue
              const mask = styles.maskImage && styles.maskImage !== 'none'
                ? styles.maskImage
                : (styles.webkitMaskImage || 'none')
              const pseudoBox = !after || (parseFloat(styles.width) > 0 && parseFloat(styles.height) > 0)
              return {
                fill: styles.backgroundColor,
                opacity: Number(styles.opacity),
                mask,
                box: pseudoBox,
              }
            }
            return null
          } finally {
            probe?.remove()
          }
        },
        { selector, probeIn, pseudo },
      )
      if (measured === null) fail(`${what} — ${selector}${pseudo ?? ''} matched nothing visible, so it was NOT measured`)
      else glyphSamples.push({ what, ink, ...measured })
    }
    for (const wrong of wrongGlyphInks(glyphSamples, { CanvasText: mode.canvasText, LinkText: mode.linkText })) {
      fail(
        `${wrong.what} failed forced-colors glyph check (fill=${wrong.fill}, expected ${wrong.ink}, ` +
          `opacity=${wrong.opacity}, mask=${String(wrong.mask).slice(0, 24)}, box=${wrong.box}; Canvas is ${mode.canvas})`,
      )
    }
    return { findings, renders: 1, loads: 1, samples, glyphs: glyphSamples.length }
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * The local-search dialog, opened, queried and read — see SEARCH_DIALOG_URL for why this is the only
 * place it can be measured. Every precondition the measurement depends on is asserted, because a
 * pass that never reached the faded excerpts would report them fine and prove nothing.
 */
const runSearchDialogTask = async (task, { browser, base }) => {
  const { theme, width, url } = task
  const findings = []
  const fail = (message) => findings.push(message)

  const context = await browser.newContext({ colorScheme: theme })
  try {
    await context.addInitScript(themeInitScript(theme))
    // The detailed list is where the excerpts are; VitePress remembers the toggle here.
    await context.addInitScript(`try { localStorage.setItem('${SEARCH_DETAILED_LIST_KEY}', 'true') } catch {}`)
    const page = await context.newPage()
    const pageErrors = []
    page.on('pageerror', (e) => pageErrors.push(`page error: ${String(e).slice(0, 160)}`))
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT })
    await page.goto(`${base}${url}`, { waitUntil: 'load' })
    // The search button does nothing until the app has mounted; `load` alone does not say so.
    await waitUntilReady(page, width)

    await page.locator('.DocSearch-Button').first().click()
    await page.locator('.VPLocalSearchBox input').fill(SEARCH_DIALOG_QUERY)
    await page.waitForFunction(
      (min) => document.querySelectorAll('.VPLocalSearchBox .result').length >= min &&
        document.querySelector('.VPLocalSearchBox .result.selected .excerpt') !== null,
      SEARCH_DIALOG_MIN_RESULTS,
      { timeout: SEARCH_DIALOG_SETTLE_MS },
    ).catch(() => fail(
      `fewer than ${SEARCH_DIALOG_MIN_RESULTS} results with a selected excerpt for "${SEARCH_DIALOG_QUERY}" ` +
        `within ${SEARCH_DIALOG_SETTLE_MS}ms, so the faded state was NOT reached`,
    ))
    // Colours cross-fade; a colour read mid-transition is neither the old one nor the new one.
    await page.waitForFunction(
      () => document.getAnimations().every((animation) => animation.playState !== 'running'),
      undefined,
      { timeout: SEARCH_DIALOG_SETTLE_MS },
    ).catch(() => fail(`animations were still running after ${SEARCH_DIALOG_SETTLE_MS}ms, so nothing was measured at rest`))

    // One expression, so the collector gets the side reader as a function rather than as a string.
    const seen = await page.evaluate(
      `(${collectSearchDialogSamples})(${JSON.stringify('.VPLocalSearchBox')}, ${readBorderSides})`,
    )
    const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    if (dark !== (theme === 'dark')) fail(`theme not applied before measuring (html.dark=${dark})`)
    for (const problem of searchDialogCoverageProblems(seen)) fail(problem)
    // Open, the dialog is the only place its key hints and button titles exist; SEARCH_DIALOG_URL
    // is a Russian page, so this is where its Russian labels are read.
    const labels = await page.evaluate(`(${collectSpokenLabels})(${JSON.stringify('.VPLocalSearchBox')})`)
    if (labels.length === 0) fail('the open search dialog announced no labels at all, so its language was NOT read')
    for (const problem of untranslatedLabelProblems(labels)) fail(problem)
    const owed = await page.evaluate(`(${collectLabelContract})(${JSON.stringify(SEARCH_DIALOG_LABEL_CONTRACT)})`)
    for (const problem of labelContractProblems(owed, SEARCH_DIALOG_LABEL_CONTRACT, { article: true })) fail(problem)

    const verdict = judgeSearchDialog(seen.samples)
    for (const problem of verdict.problems) fail(problem)

    // Verify search-dialog icon controls (Back, Display details, Clear) clear 44×44 at mobile width.
    if (theme === 'dark') {
      await page.setViewportSize({ width: 390, height: VIEWPORT_HEIGHT })
      const dialogTargets = await page.evaluate((min) => {
        const buttons = [...document.querySelectorAll('.VPLocalSearchBox .shell .search-actions button')]
          .filter((el) => el.getBoundingClientRect().height > 0 && getComputedStyle(el).visibility !== 'hidden')
        return {
          count: buttons.length,
          small: buttons
            .map((el) => ({
              what: (el.getAttribute('title') || el.getAttribute('aria-label') || el.className).toString().trim().slice(0, 28),
              w: Math.round(el.getBoundingClientRect().width),
              h: Math.round(el.getBoundingClientRect().height),
            }))
            .filter((b) => b.w < min || b.h < min),
        }
      }, MIN_TOUCH_TARGET)
      if (dialogTargets.count < 3) {
        fail(`search dialog at 390px rendered only ${dialogTargets.count} visible action button(s), expected at least 3`)
      }
      if (dialogTargets.small.length) {
        const shown = dialogTargets.small.map((s) => `"${s.what}" ${s.w}×${s.h}px`).join(', ')
        fail(`${dialogTargets.small.length} search-dialog touch target(s) under ${MIN_TOUCH_TARGET}px at 390px: ${shown}`)
      }
    }

    for (const problem of pageErrors) fail(problem)
    const texts = seen.samples.reduce((sum, sample) => sum + (sample.count ?? 0), 0)
    return { findings, renders: 1, loads: 1, dialog: { texts, excerptTexts: seen.measured?.fadedExcerptTexts ?? 0, lowest: verdict.lowest } }
  } finally {
    await context.close().catch(() => {})
  }
}

/**
 * The header, by keyboard — see FOCUS_RING_URL. Tab from the top of the page until focus leaves the
 * header, reading the ring of every control on the way.
 */
const runFocusRingTask = async (task, { browser, base }) => {
  const { theme, width, url } = task
  const findings = []
  const fail = (message) => findings.push(message)

  const context = await browser.newContext({ colorScheme: theme })
  try {
    await context.addInitScript(themeInitScript(theme))
    const page = await context.newPage()
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT })
    await page.goto(`${base}${url}`, { waitUntil: 'load' })
    await waitUntilReady(page, width)
    const dark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    if (dark !== (theme === 'dark')) fail(`theme not applied before measuring (html.dark=${dark})`)

    const samples = []
    for (let press = 0; press < FOCUS_RING_MAX_TABS; press++) {
      await page.keyboard.press('Tab')
      const sample = await page.evaluate(
        `(${readRingAtRest})(${collectFocusRingSample}, ${JSON.stringify(FOCUS_RING_REGION)}, ${JSON.stringify(FOCUS_RING_STOPS[width])}, ${JSON.stringify(FREEZE_MOTION_CSS)})`,
      )
      if (!sample) continue
      if (!sample.inRegion) break
      samples.push(sample)
    }

    const verdict = judgeFocusRings(samples, FOCUS_RING_STOPS[width])
    for (const problem of verdict.problems) fail(problem)
    return { findings, renders: 1, loads: 1, rings: { measured: verdict.measured, lowest: verdict.lowest } }
  } finally {
    await context.close().catch(() => {})
  }
}

const FIXED_PASS_RUNNERS = {
  'reduced-motion': runReducedMotionTask,
  'forced-colors': runForcedColorsTask,
  'search-dialog': runSearchDialogTask,
  'focus-ring': runFocusRingTask,
}

/** Every kind of unit `planUnits` can produce has something that runs it. */
export const UNIT_KINDS = ['layout-session', ...Object.keys(FIXED_PASS_RUNNERS)]

/**
 * One pool slot and every assertion in it: a layout session, or one fixed pass. Resolves with one
 * result per entry, in entry order. An error — a navigation timeout, a closed browser — is
 * rethrown with the render it happened in, because "Timeout 30000ms exceeded" alone does not say
 * which of two hundred renders to look at; the session wraps its own, since it knows which width
 * it was on.
 */
export const runUnit = async (unit, env) => {
  if (unit.kind === 'layout-session') return runLayoutSession(unit.entries, env)
  const runner = FIXED_PASS_RUNNERS[unit.kind]
  if (!runner) throw new Error(`no runner for a ${unit.kind} task`)
  const [{ task }] = unit.entries
  try {
    return [await runner(task, env)]
  } catch (error) {
    throw new Error(`${where(task)}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}

const loadAxeSource = () => {
  const axePath = findAxe()
  if (!axePath) {
    throw new Error(
      'axe-core is not installed, so the accessibility pass cannot run.\n' +
        'Run `npm ci`. Refusing to report a pass without it.',
    )
  }
  return readFileSync(axePath, 'utf8')
}

const loadChromium = async () => {
  try {
    return (await import('playwright')).chromium
  } catch {
    throw new Error('playwright is not installed. Run `npm ci`.')
  }
}

/**
 * An honoured `PLAYWRIGHT_CHROMIUM_PATH` comes back as the only candidate, so this loop can no
 * longer walk past the binary the operator named: a bad path throws before the loop is entered,
 * and a good one that fails to launch is reported rather than substituted. With no override set
 * the fall-through below is unchanged, because there it is a convenience with nothing to
 * contradict.
 */
const launchBrowser = async (chromium) => {
  let lastError
  for (const options of launchCandidates(process.env.PLAYWRIGHT_CHROMIUM_PATH)) {
    try {
      return { browser: await chromium.launch(options), chosen: options }
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(
    'Could not launch Chromium for the layout check.\n' +
      `  ${String(lastError).split('\n')[0]}\n` +
      '  Install it with `npx playwright install chromium`, or set\n' +
      '  PLAYWRIGHT_CHROMIUM_PATH to a Chromium binary.',
  )
}

/** The one static server every task shares. It only reads, so sharing it cannot couple tasks. */
const startServer = (dist) =>
  new Promise((ready, refuse) => {
    const server = createServer(async (req, res) => {
      const file = resolveFile(dist, req.url)
      if (!file) {
        res.writeHead(404).end('not found')
        return
      }
      try {
        const body = await readFile(file)
        res.writeHead(200, {
          'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
          'Content-Length': body.length,
        })
        res.end(body)
      } catch {
        // Answered rather than thrown: the page logs a failed resource, which is a finding, and the
        // server keeps serving everyone else.
        if (!res.headersSent) res.writeHead(500)
        res.end('read failed')
      }
    })
    server.once('error', refuse)
    server.listen(0, '127.0.0.1', () => ready(server))
  })

const stopServer = (server) =>
  new Promise((stopped) => {
    server.close(() => stopped())
    // Keep-alive sockets would otherwise hold `close` open, and with it the process.
    server.closeAllConnections()
  })

/**
 * The browser half of the gate: one server, one Chromium, the tasks through a bounded pool.
 * Resolves with each render's result in plan order and the number of renders that completed.
 *
 * Everything here holds two things that keep the event loop alive: a listening socket and a
 * Chromium. Teardown therefore belongs in `finally` and not on the happy path — a throw halfway
 * through the run used to leave both alive, and `main().catch()` would set process.exitCode on a
 * process that then never exited. A hung gate is worse than a failed one: CI waits for its timeout
 * and a person reads a live terminal as work still in progress. The teardown probe at the start of
 * every real run proves this path, in a child process, against the real dist/.
 *
 * `work` is the per-unit function, a parameter only so the probe can inject a failure into a real
 * run; the gate always passes `runUnit`.
 */
export async function runLayoutGate({ tasks, concurrency, work = runUnit, dist = DIST, onLaunch = () => {} }) {
  const axeSource = loadAxeSource()
  const chromium = await loadChromium()
  const server = await startServer(dist)
  const inFlight = new Set()
  let browser

  try {
    const launched = await launchBrowser(chromium)
    browser = launched.browser
    onLaunch(launched.chosen)
    const env = { browser, base: `http://127.0.0.1:${server.address().port}`, axeSource }
    const units = planUnits(tasks)
    const unitResults = await runPool(units, concurrency, (unit) => work(unit, env), inFlight)
    const results = resultsInPlanOrder(units, unitResults, tasks.length)
    const completed = results.reduce((sum, result) => sum + (result?.renders ?? 0), 0)
    const loads = results.reduce((sum, result) => sum + (result?.loads ?? 0), 0)
    return { results, completed, loads }
  } finally {
    // Browser first: closing it is what makes every in-flight Playwright call reject, so the tasks
    // still running after a failure settle promptly instead of waiting out a navigation timeout.
    // Both waits are bounded and neither may replace the original error — an already-dead browser
    // rejects here, and that rejection would otherwise be the only thing anyone saw.
    if (browser) await settlesWithin(browser.close(), BROWSER_CLOSE_TIMEOUT_MS)
    await settlesWithin(Promise.allSettled([...inFlight]), IN_FLIGHT_SETTLE_TIMEOUT_MS)
    await stopServer(server)
  }
}

/**
 * The code the probe child runs. It leaves by `reportFatal` — `process.exitCode`, not an uncaught
 * exception — because an uncaught exception ends a process whatever it still holds, and would hide
 * the very hang this exists to catch. It imports the runner rather than invoking the CLI, so the
 * probe cannot start another probe.
 */
const probeSource = (moduleUrl) => `
import { runLayoutGate, runUnit, planProbeTasks, reportFatal, TEARDOWN_PROBE_MARKER } from ${JSON.stringify(moduleUrl)}
let finished = 0
runLayoutGate({
  tasks: planProbeTasks(),
  concurrency: ${PROBE_CONCURRENCY},
  work: async (unit, env) => {
    const result = await runUnit(unit, env)
    finished += 1
    if (finished === ${PROBE_FAIL_AFTER}) throw new Error(TEARDOWN_PROBE_MARKER)
    return result
  },
}).then(() => reportFatal(new Error('the injected failure never fired')), reportFatal)
`

/**
 * Runs the probe and returns `teardownProblems` for it. The child gets its own process group so a
 * hung one is killed together with its Chromium, and the verdict waits for `close` — every stdio
 * stream shut — rather than the first sign of the marker.
 */
const proveTeardown = () =>
  new Promise((done) => {
    const child = spawn(
      process.execPath,
      ['--experimental-strip-types', '--input-type=module', '-e', probeSource(import.meta.url)],
      { cwd: REPO_ROOT, detached: true, stdio: ['ignore', 'ignore', 'pipe'] },
    )
    let stderr = ''
    let timedOut = false
    child.stderr.on('data', (chunk) => { stderr += chunk })
    const timer = setTimeout(() => {
      timedOut = true
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }, TEARDOWN_DEADLINE_MS)
    child.once('error', (error) => {
      clearTimeout(timer)
      done([`could not start: ${error.message}`])
    })
    child.once('close', (code, signal) => {
      clearTimeout(timer)
      done(teardownProblems({ timedOut, code, signal, stderr }))
    })
  })

/**
 * The permalink verdict, on headings this repository actually has: the pinned one is the defect,
 * read from the build before the fix; the plain one is what VitePress gets right by itself.
 */
function selfTestHeadingAnchors() {
  const PAGE = 'https://docs.antidrain.me/ru/quick-start/'
  const pinned = { id: '1-otkroyte-workspace', shown: '1. Откройте рабочую область' }
  const clean = [
    { ...pinned, label: 'Permalink to "1. Откройте рабочую область"' },
    { ...pinned, label: 'Ссылка на раздел «1. Откройте рабочую область»' },
    { id: 'faq', shown: 'FAQ', label: 'Permalink to "FAQ"' },
    { id: 'permit', shown: 'Что такое «Перевод по подписи (Permit)»?', label: 'Ссылка на раздел «Что такое „Перевод по подписи (Permit)“?»' },
    // A fragment written percent-encoded leads to the same heading.
    { id: 'что-такое', shown: 'Что такое', label: 'Ссылка на раздел «Что такое»', href: `#${encodeURIComponent('что-такое')}` },
    // Codex's probe: the page's own path before the fragment, and the full address, open the same heading.
    { id: 'key-hints-probe', shown: 'Кошелёк', label: 'Ссылка на раздел «Кошелёк»', href: '/ru/quick-start/#key-hints-probe' },
    { id: 'key-hints-probe', shown: 'Кошелёк', label: 'Ссылка на раздел «Кошелёк»', href: `${PAGE}#key-hints-probe` },
  ]
  // A permalink leads to its own heading unless a case says otherwise.
  const article = (headings) => ({ page: PAGE, container: true, headings: headings.map((heading) => ({ href: heading.id ? `#${heading.id}` : null, ...heading })) })
  if (headingAnchorProblems(article(clean)).length !== 0) {
    throw new Error(`Layout check self-test failed: clean permalinks were judged ${JSON.stringify(headingAnchorProblems(article(clean)))}`)
  }
  const cases = [
    [{ ...pinned, label: 'Permalink to "1. Откройте рабочую область {#1-otkroyte-workspace}"' }, 'markdown source the heading does not show', 'a pinned anchor in the name'],
    [{ id: 'x', shown: 'Use approve', label: 'Permalink to "Use `approve`"' }, 'does not contain the heading\'s text', 'inline-code backticks in the name'],
    [{ id: 'x', shown: 'Важно', label: 'Permalink to "**Важно**"' }, 'markdown source the heading does not show', 'emphasis markers in the name'],
    [{ ...pinned, label: '' }, 'has no accessible name', 'a permalink with no name'],
    [{ ...pinned, label: null }, 'has no permalink', 'a heading whose permalink vanished'],
    [{ ...pinned, label: 'Permalink to "1. Откройте рабочую область"', href: null }, 'has no href, so it is not a link', 'a permalink whose href was dropped'],
    [{ ...pinned, label: 'Permalink to "1. Откройте рабочую область"', href: '#faq' }, 'leads to "#faq", not to its own heading', 'a permalink to another heading'],
    [{ ...pinned, label: 'Permalink to "1. Откройте рабочую область"', href: '/ru/#1-otkroyte-workspace' }, 'not to its own heading', 'a permalink that leaves the page'],
    [{ ...pinned, label: 'Permalink to "1. Откройте рабочую область"', href: 'https://antidrain.me/ru/quick-start/#1-otkroyte-workspace' }, 'not to its own heading', 'a permalink to the same path on another host'],
    [{ ...pinned, label: 'Permalink to "1. Откройте рабочую область"', href: '/ru/quick-start/' }, 'not to its own heading', 'a permalink to the page with no fragment'],
    [{ id: '', shown: 'Без id', label: 'Ссылка на раздел «Без id»', href: '#' }, 'has no id', 'a heading with no id'],
  ]
  for (const [anchor, fragment, description] of cases) {
    if (!headingAnchorProblems(article([anchor])).some((problem) => problem.includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(headingAnchorProblems(article([anchor])))}`)
    }
  }
  // Codex's round-4 probe: `<base href="/en/">` on the Russian page, and a permalink written `./#id`.
  // The browser opens /en/#id — another page — so the permalink does not lead to its heading.
  const underBase = (base, href) =>
    headingAnchorProblems({ ...article([{ id: 'bystryy-start', shown: 'Быстрый старт', label: 'Ссылка на раздел «Быстрый старт»', href }]), base })
  // A bare `#id` resolves against the base too, so the same `<base>` sends it off the page as well.
  for (const href of ['./#bystryy-start', '#bystryy-start']) {
    const elsewhere = underBase('https://docs.antidrain.me/en/', href)
    if (!elsewhere.some((problem) => problem.includes(`leads to "${href}", not to its own heading`))) {
      throw new Error(`Layout check self-test failed: "${href}", which a <base> sends to another page, was judged ${JSON.stringify(elsewhere)}`)
    }
  }
  for (const [base, href] of [['https://docs.antidrain.me/en/', '/ru/quick-start/#bystryy-start'], ['https://docs.antidrain.me/en/', `${PAGE}#bystryy-start`], [PAGE, './#bystryy-start']]) {
    const judged = underBase(base, href)
    if (judged.length !== 0) throw new Error(`Layout check self-test failed: "${href}" under base ${base}, which opens the heading, was judged ${JSON.stringify(judged)}`)
  }
  // A one-paragraph article owes no permalink; an article whose container is gone was not read.
  if (headingAnchorProblems(article([]), { article: true }).length !== 0) {
    throw new Error(`Layout check self-test failed: an article with no headings was judged ${JSON.stringify(headingAnchorProblems(article([])))}`)
  }
  if (!headingAnchorProblems({ container: false, headings: [] }, { article: true }).some((problem) => problem.includes('no .vp-doc on this article'))) {
    throw new Error('Layout check self-test failed: an article without its container read as clean')
  }
  if (headingAnchorProblems({ container: false, headings: [] }, { article: false }).length !== 0) {
    throw new Error('Layout check self-test failed: the root picker, which has no article container, was judged')
  }
  if (!isArticle('/ru/quick-start/') || !isArticle('/en/') || isArticle('/')) {
    throw new Error('Layout check self-test failed: isArticle does not tell an article from the root picker')
  }
}

/**
 * The label-language verdict, on labels this repository rendered: the failing ones are what its
 * Russian pages announced before the theme config and the label transform reached them.
 */
function selfTestSpokenLabels() {
  const ru = (where, source, text) => ({ where, source, text, lang: 'ru' })
  const clean = [
    ru('a.VPSkipLink', 'visually hidden text', 'Перейти к основному контенту'),
    ru('a.header-anchor', 'aria-label', 'Ссылка на раздел «Use approve»'),
    ru('VPLocalSearchBox kbd', 'aria-label', 'клавиша Enter'),
    ru('VPDoc li', 'title', 'Перевод по подписи (Permit)'),
    ru('VPSocialLink a', 'aria-label', 'Telegram'),
    ru('VPNavBarTitle span', 'visually hidden text', 'AntiDrain Docs'),
    { where: 'a.header-anchor', source: 'aria-label', text: 'Permalink to "Quick Start"', lang: 'en' },
    { where: 'VPLocalSearchBox kbd', source: 'aria-label', text: 'enter', lang: 'en-US' },
    { ...ru('VPDocOutlineItem a.outline-link', 'title', 'nonce'), repeatsShownText: true },
    { where: 'a.lang-toggle', source: 'aria-label', text: 'EN/RU: Switch language to Russian', lang: 'en-US' },
    { where: 'a.header-anchor', source: 'aria-label', text: 'Permalink to "Что такое RPC?"', lang: 'en' },
  ]
  if (untranslatedLabelProblems(clean).length !== 0) {
    throw new Error(`Layout check self-test failed: clean labels were judged ${JSON.stringify(untranslatedLabelProblems(clean))}`)
  }
  const cases = [
    [ru('a.VPSkipLink', 'visually hidden text', 'Skip to content'), '"Skip to content" is English', 'the skip link'],
    [ru('VPNavBarHamburger button', 'aria-label', 'mobile navigation'), '"mobile navigation" is English', 'the hamburger'],
    [ru('a.header-anchor', 'aria-label', 'Permalink to "Быстрый старт"'), '"Permalink to "…"" is English', 'a permalink around Russian heading text'],
    [ru('VPLocalSearchBox kbd', 'aria-label', 'up arrow'), '"up arrow" is English', 'a search key hint'],
    [ru('VPDoc button.copy', 'CSS content once copied', 'Copied'), '"Copied" is English', 'the copied flash'],
    [{ ...ru('VPDoc button.copy', 'title', 'Copy Code'), repeatsShownText: false }, '"Copy Code" is English', 'the copy button'],
    [{ where: 'a.lang-toggle', source: 'title', text: 'Switch to English', lang: 'ru-RU' }, 'is English on a Russian page', 'a region-tagged Russian page'],
    [{ where: 'a.lang-toggle', source: 'aria-label', text: 'Переключить на русский', lang: 'en' }, 'is Russian on an English page', 'the English toggle naming its target in Russian'],
  ]
  for (const [label, fragment, description] of cases) {
    if (!untranslatedLabelProblems([label]).some((problem) => problem.includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(untranslatedLabelProblems([label]))}`)
    }
  }
  // The contract: every owed control found and labelled is clean; a missing or unlabelled one is not.
  const full = (contract, overrides = {}) =>
    contract.map(({ name, selector, source, min }) => ({ name, selector, source, found: Math.max(min, 1), unlabelled: 0, ...(overrides[name] ?? {}) }))
  for (const [contract, article] of [[PAGE_LABEL_CONTRACT, true], [PAGE_LABEL_CONTRACT, false], [SEARCH_DIALOG_LABEL_CONTRACT, true]]) {
    if (labelContractProblems(full(contract), contract, { article }).length !== 0) {
      throw new Error(`Layout check self-test failed: a complete label contract was judged ${JSON.stringify(labelContractProblems(full(contract), contract, { article }))}`)
    }
  }
  const contractCases = [
    [PAGE_LABEL_CONTRACT, { hamburger: { unlabelled: 1 } }, true, 'hamburger (.VPNavBarHamburger): 1 of 1 carry no aria-label', 'a hamburger that lost its aria-label'],
    [PAGE_LABEL_CONTRACT, { 'skip link': { found: 0 } }, false, 'skip link (.VPSkipLink) was found 0 time(s)', 'a page with no skip link'],
    [PAGE_LABEL_CONTRACT, { sidebar: { found: 0 } }, true, 'sidebar (nav#VPSidebarNav) was found 0 time(s)', 'an article with no sidebar'],
    [PAGE_LABEL_CONTRACT, { 'header link list': { unlabelled: 1 } }, false, 'header link list (nav.VPNavBarMenu): 1 of 1 carry no accessible name', 'a header nav detached from its label'],
    [PAGE_LABEL_CONTRACT, { 'code copy button': { found: 2, unlabelled: 2, owed: 2 } }, true, '2 of 2 carry no title', 'copy buttons with no title'],
    [PAGE_LABEL_CONTRACT, { 'code copy button': { found: 0, owed: 1 } }, true, 'code copy button (.vp-doc button.copy) was found 0 time(s), not at least 1, one per', 'a code block whose copy button vanished'],
    [PAGE_LABEL_CONTRACT, { 'code copy confirmation': { found: 1, unlabelled: 1, owed: 1 } }, true, '1 of 1 carry no text to show once copied', 'a copy button that shows nothing once copied'],
    [SEARCH_DIALOG_LABEL_CONTRACT, { 'key hint': { found: 3 } }, true, 'not at least 4', 'a dialog with three key hints'],
    [SEARCH_DIALOG_LABEL_CONTRACT, { 'key hint': { found: 4, unlabelled: 1 } }, true, '1 of 4 carry no aria-label', 'a key hint that lost its label'],
  ]
  for (const [contract, overrides, article, fragment, description] of contractCases) {
    const judged = labelContractProblems(full(contract, overrides), contract, { article })
    if (!judged.some((problem) => problem.includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(judged)}`)
    }
  }
  if (labelContractProblems(full(PAGE_LABEL_CONTRACT, { sidebar: { found: 0 } }), PAGE_LABEL_CONTRACT, { article: false }).length !== 0) {
    throw new Error('Layout check self-test failed: the root picker was held to an article\'s sidebar')
  }
  if (!labelContractProblems([], PAGE_LABEL_CONTRACT, { article: true }).some((problem) => problem.includes('was not read at all'))) {
    throw new Error('Layout check self-test failed: a contract read as nothing was judged clean')
  }

  const twice = untranslatedLabelProblems([
    ru('a.header-anchor', 'aria-label', 'Permalink to "Один"'),
    ru('a.header-anchor', 'aria-label', 'Permalink to "Два"'),
  ])
  if (twice.length !== 1 || !twice[0].includes('(2 times)')) {
    throw new Error(`Layout check self-test failed: two permalinks of one pattern were judged ${JSON.stringify(twice)}`)
  }
}

/**
 * The label collector, against a stand-in document: what it reads as each control's label, from
 * each kind of source. The verdict above is only as good as this reading.
 */
function selfTestCollectLabelContract() {
  const element = (attributes = {}, text = '', custom = {}) => ({ getAttribute: (name) => attributes[name] ?? null, textContent: text, custom })
  const collect = (matches, byId, contract) => {
    const saved = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle }
    globalThis.document = {
      querySelectorAll: (selector) => matches[selector] ?? [],
      getElementById: (id) => (id in byId ? element({}, byId[id]) : null),
    }
    globalThis.getComputedStyle = (target) => ({ getPropertyValue: (name) => target.custom[name] ?? '' })
    try {
      return collectLabelContract(contract)
    } finally {
      Object.assign(globalThis, saved)
    }
  }
  const nav = PAGE_LABEL_CONTRACT.find(({ name }) => name === 'header link list')
  for (const [attributes, byId, unlabelled, description] of [
    [{ 'aria-labelledby': 'main-nav-aria-label' }, { 'main-nav-aria-label': 'Основная навигация' }, 0, 'a nav named by its span'],
    [{}, { 'main-nav-aria-label': 'Основная навигация' }, 1, 'a nav whose aria-labelledby was removed, its span still there'],
    [{ 'aria-labelledby': 'main-nav-aria-label' }, {}, 1, 'a nav pointing at a span that is gone'],
    [{ 'aria-labelledby': 'main-nav-aria-label' }, { 'main-nav-aria-label': '  ' }, 1, 'a nav pointing at an empty span'],
    // Codex's probe: aria-labelledby removed, the nav named directly.
    [{ 'aria-label': 'Основная навигация' }, {}, 0, 'a nav named by aria-label'],
    [{ 'aria-labelledby': 'gone', 'aria-label': 'Основная навигация' }, {}, 0, 'a nav whose aria-labelledby names nothing, with aria-label to fall back on'],
    [{ 'aria-label': '  ' }, {}, 1, 'a nav with an empty aria-label'],
  ]) {
    const [seen] = collect({ [nav.selector]: [element(attributes)] }, byId, [nav])
    if (seen.found !== 1 || seen.unlabelled !== unlabelled) {
      throw new Error(`Layout check self-test failed: the collector read ${description} as ${JSON.stringify(seen)}`)
    }
  }
  // Code blocks and their copy buttons: one owed per block, and the painted "Copied" read unquoted.
  const copy = PAGE_LABEL_CONTRACT.filter(({ name }) => name.startsWith('code copy'))
  const COPIED = '--vp-code-copy-copied-text-content'
  const button = (copied) => element({ title: 'Скопировать код' }, '', { [COPIED]: copied })
  const { per, perHas } = PAGE_LABEL_CONTRACT.find(({ name }) => name === 'code copy button')
  // What the per selector finds, by its class tokens and whether a <pre> is its direct child.
  const owner = (classes, directPre) => ({ classList: classes.split(' '), querySelector: (selector) => (selector === perHas && directPre ? {} : null) })
  const codeBlock = () => owner('language-text vp-adaptive-theme', true)
  const proseNote = () => owner('language-note', false)
  for (const [owners, buttons, judged, description] of [
    [[codeBlock()], [button('"Скопировано"')], [], 'a code block with its button'],
    [[codeBlock()], [], ['was found 0 time(s), not at least 1', 'was found 0 time(s), not at least 1'], 'a code block whose button vanished'],
    [[codeBlock()], [button("''")], ['1 of 1 carry no text to show once copied'], 'a button that paints an empty string once copied'],
    [[], [], [], 'a page with no code'],
    // Codex's probe: two code blocks and a `<div class="language-note">` paragraph.
    [[codeBlock(), proseNote(), codeBlock()], [button('"Скопировано"'), button('"Скопировано"')], [], 'two code blocks beside a prose note classed language-note'],
    [[codeBlock(), proseNote(), codeBlock()], [button('"Скопировано"')], ['was found 1 time(s), not at least 2', 'was found 1 time(s), not at least 2'], 'a missing button beside a prose note'],
    // Codex's round-4 probe: an HTML example whose class only contains "language-".
    [[codeBlock(), owner('plain-language-example', true)], [button('"Скопировано"')], [], 'a code block beside <div class="plain-language-example"><pre>'],
    // The known limit, pinned: a <pre> wrapped in another element is not a VitePress code block.
    [[owner('language-text vp-adaptive-theme', false)], [], [], 'a <pre> wrapped inside a language- block (known limit)'],
  ]) {
    const seen = collect({ [per]: owners, '.vp-doc button.copy': buttons }, {}, copy)
    const problems = labelContractProblems(seen, copy, { article: true })
    if (problems.length !== judged.length || !judged.every((fragment, index) => problems[index].includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(problems)}`)
    }
  }
}

/**
 * The chrome collector, against a stand-in document: which footer links it counts as going to a
 * place. The same URL written differently counts; another path, a query or no href does not.
 */
function selfTestCollectChromeText() {
  const link = (href, text) => ({ hasAttribute: (name) => name === 'href' && href !== null, getAttribute: () => href, textContent: text })
  const region = (links) => ({ querySelectorAll: () => links })
  const read = (links) => {
    const saved = { document: globalThis.document, NodeFilter: globalThis.NodeFilter }
    globalThis.NodeFilter = { SHOW_TEXT: 4 }
    globalThis.document = {
      baseURI: 'https://docs.antidrain.me/en/quick-start/',
      documentElement: { getAttribute: () => 'en-US' },
      querySelector: (selector) => (selector === '.VPFooter' ? region(links) : region([])),
      createTreeWalker: () => ({ nextNode: () => null }),
    }
    try {
      return collectChromeText(PLACE_URLS.en).regions.find(({ region: name }) => name === 'footer').links.workspace
    } finally {
      Object.assign(globalThis, saved)
    }
  }
  for (const [href, counted, description] of [
    [PLACE_URLS.en.workspace, true, 'the place\'s URL as written in config.ts'],
    [PLACE_URLS.en.workspace.replace('antidrain.me', 'ANTIDRAIN.me:443'), true, 'the same URL with a capitalised host and the default port'],
    [`${PLACE_URLS.en.workspace}/`, false, 'another path'],
    [`${PLACE_URLS.en.workspace}?from=docs`, false, 'a query'],
    [PLACE_URLS.ru.workspace, false, 'the Russian screen\'s URL, which an English page does not owe'],
    ['https://antidrain.me/workspace', false, 'the bare host, which the site redirects'],
    [null, false, 'no href'],
  ]) {
    const seen = read([link(href, 'Workspace')])
    if ((seen.length === 1) !== counted) {
      throw new Error(`Layout check self-test failed: a footer link with ${description} was ${counted ? 'not ' : ''}counted — ${JSON.stringify(seen)}`)
    }
  }
}

/** The place-name verdict, on the header and footer this repository rendered before and after the fix. */
function selfTestChromePlaceNames() {
  const W = PLACE_URLS.en.workspace
  const R = PLACE_URLS.en.referral
  const WR = PLACE_URLS.ru.workspace
  // The URL table itself: one host (the canonical www), the English screens unprefixed, the Russian
  // ones under /ru — the way the site serves them. A bare `antidrain.me` is a 308 away from here.
  for (const [lang, place, expected] of [
    ['en', 'workspace', 'https://www.antidrain.me/workspace'],
    ['en', 'referral', 'https://www.antidrain.me/affiliate'],
    ['en', 'home', 'https://www.antidrain.me/'],
    ['ru', 'workspace', 'https://www.antidrain.me/ru/workspace'],
    ['ru', 'referral', 'https://www.antidrain.me/ru/affiliate'],
    ['ru', 'home', 'https://www.antidrain.me/ru'],
  ]) {
    if (placeUrl(lang, place) !== expected) {
      throw new Error(`Layout check self-test failed: placeUrl(${lang}, ${place}) is ${placeUrl(lang, place)}, not ${expected}`)
    }
  }
  const page = (lang, header, footer) => ({
    lang,
    regions: [
      header ? { region: 'header', present: true, ...header } : { region: 'header', present: false, text: '', links: {} },
      footer ? { region: 'footer', present: true, ...footer } : { region: 'footer', present: false, text: '', links: {} },
    ],
  })
  const ruHeader = { text: 'AntiDrain Поиск Основная навигация Открыть рабочую область EN RU', links: { workspace: ['Открыть рабочую область'], referral: [] } }
  const ruFooter = { text: 'antidrain.me · Рабочая область · Партнёрская программа AntiDrain', links: { workspace: ['Рабочая область'], referral: ['Партнёрская программа'], home: ['antidrain.me'] } }
  const enHeader = { text: 'AntiDrain Search Main Navigation Open Workspace EN RU', links: { workspace: ['Open Workspace'], referral: [] } }
  const enFooter = { text: 'antidrain.me · Workspace · Affiliate Program AntiDrain', links: { workspace: ['Workspace'], referral: ['Affiliate Program'], home: ['antidrain.me'] } }
  const rootHeader = { text: 'AntiDrain Main Navigation EN RU', links: { workspace: [], referral: [] } }
  for (const [seen, article, locale, description] of [
    [page('ru', ruHeader, ruFooter), true, 'ru', 'a Russian article'],
    [page('ru-RU', ruHeader, ruFooter), true, 'ru', 'a Russian article whose lang carries a region'],
    [page('en', enHeader, enFooter), true, 'en', 'an English article'],
    [page('en', rootHeader, enFooter), false, 'en', 'the root picker, which has no header button'],
  ]) {
    const judged = chromePlaceNameProblems(seen, { article, locale })
    if (judged.length !== 0) throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(judged)}`)
  }
  const cases = [
    [page('ru', { text: 'Основная навигация Открыть workspace', links: { workspace: ['Открыть workspace'] } }, ruFooter), `the header calls ${WR} "Открыть workspace"`, 'the old Russian header button'],
    [page('ru-RU', ruHeader, { text: 'antidrain.me · workspace · affiliate', links: { workspace: ['workspace'], referral: ['affiliate'] } }), '"workspace", "affiliate" in Latin', 'the old Russian footer'],
    [page('en', { text: 'Main Navigation Open workspace', links: { workspace: ['Open workspace'] } }, enFooter), 'header names "workspace" in lower case', 'the old English header button'],
    [page('en', enHeader, { text: 'antidrain.me · Dashboard · Rewards', links: { workspace: ['Dashboard'], referral: ['Rewards'] } }), `the footer calls ${R} "Rewards"`, 'wrong names with neither old word'],
    [page('en', enHeader, { text: 'antidrain.me', links: { workspace: [], referral: [] } }), `the footer has no link to ${W}`, 'a footer that lost its links'],
    [page('ru', ruHeader, null), 'the footer was not found', 'a page whose footer is gone'],
    [page('en', null, enFooter), 'the header was not found', 'a page whose header is gone'],
    [page('ru', rootHeader, ruFooter), `the header has no link to ${WR}`, 'an article with no header button'],
    [page('ru', ruHeader, { text: 'antidrain.me · Рабочая область · Партнёрская программа AntiDrain', links: { workspace: [], referral: [] } }), `the footer has no link to ${WR}`, 'a Russian footer that still links the English screen'],
  ]
  for (const [seen, fragment, description] of cases) {
    const judged = chromePlaceNameProblems(seen, { article: true, locale: /^ru/.test(seen.lang) ? 'ru' : 'en' })
    if (!judged.some((problem) => problem.includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(judged)}`)
    }
  }

  // The locale is the route's. The same chrome is right on one route and wrong on the other.
  for (const [url, locale] of [['/', 'en'], ['/en/', 'en'], ['/en/faq/', 'en'], ['/ru', 'ru'], ['/ru/', 'ru'], ['/ru/quick-start/', 'ru'], ['/rules/', 'en'], ['/ruby/', 'en']]) {
    if (routeLocale(url) !== locale) throw new Error(`Layout check self-test failed: routeLocale(${url}) is ${routeLocale(url)}, not ${locale}`)
  }
  const routed = [
    [page('en', enHeader, enFooter), 'ru', 'lang is "en" on a route that is ru', 'English chrome with lang="en" on a Russian route'],
    [page('ru', ruHeader, ruFooter), 'en', 'lang is "ru" on a route that is en', 'Russian chrome on an English route'],
    [page('en', ruHeader, ruFooter), 'ru', 'lang is "en" on a route that is ru', 'Russian chrome whose document says lang="en"'],
    [page('', ruHeader, ruFooter), 'ru', 'lang is "" on a route that is ru', 'a Russian route whose document has no lang'],
    [page('ru', ruHeader, { ...ruFooter, links: { ...ruFooter.links, home: [] } }), 'ru', `the footer has no link to ${PLACE_URLS.ru.home} — it should say "antidrain.me"`, 'a Russian footer whose brand link is gone'],
    [page('ru', ruHeader, { ...ruFooter, links: { ...ruFooter.links, home: ['AntiDrain'] } }), 'ru', `the footer calls ${PLACE_URLS.ru.home} "AntiDrain" — the site says "antidrain.me"`, 'a Russian footer whose brand link was renamed'],
    [page('en', enHeader, { ...enFooter, links: { ...enFooter.links, home: [] } }), 'en', `the footer has no link to ${PLACE_URLS.en.home} — it should say "antidrain.me"`, 'an English footer whose brand link points elsewhere'],
    [page('en', enHeader, { ...enFooter, links: { ...enFooter.links, home: ['Home'] } }), 'en', `the footer calls ${PLACE_URLS.en.home} "Home" — the site says "antidrain.me"`, 'an English footer whose brand link was replaced by "Home"'],
  ]
  for (const [seen, locale, fragment, description] of routed) {
    const judged = chromePlaceNameProblems(seen, { article: true, locale })
    if (!judged.some((problem) => problem.includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(judged)}`)
    }
  }
  // Both home links are told apart: the English brand link on a Russian route is no link to the Russian home.
  if (PLACE_URLS.en.home === PLACE_URLS.ru.home) throw new Error('Layout check self-test failed: the English and Russian homes are the same URL')
}

/**
 * The focus-ring verdict, on the defects that made it: the browser's `auto` ring VitePress gives every
 * `<button>`, and a ring drawn outside a control that starts at the top of the viewport. The colours
 * are the dark theme's ring (#4fdcc0) and page (#0c0d10); the clean case is the search field at 1440.
 */
function selfTestFocusRingVerdict() {
  const expected = { style: 'solid', width: '2px', colour: 'rgb(79, 220, 192)' }
  const page = [{ background: 'rgb(12, 13, 16)', opacity: '1' }]
  const ring = (extra = {}) => ({
    what: 'button.DocSearch-Button "Search"',
    inRegion: true,
    stops: ['search button'],
    focusVisible: true,
    ...expected,
    ring: { top: 10, left: 328, bottom: 58, right: 483 },
    viewport: { width: 1440, height: 900 },
    layers: page,
    expected,
    ...extra,
  })

  const searchOnly = [FOCUS_STOP.search]
  const judge = (samples, required = searchOnly) => judgeFocusRings(samples, required)
  const clean = judge([ring()])
  if (clean.problems.length !== 0 || clean.lowest?.ratio.toFixed(2) !== '11.41') {
    throw new Error(`Layout check self-test failed: the theme's own ring on the page was judged ${JSON.stringify(clean)}`)
  }
  const cases = [
    // The defect itself, with the values Chromium computed for it.
    [[ring({ style: 'auto', width: '5px', colour: 'rgb(238, 238, 238)' })], 'draws "auto 5px rgb(238, 238, 238)", not the theme\'s', 'the browser\'s own ring'],
    [[ring({ colour: 'rgb(16, 16, 16)' })], 'a rule outranks :focus-visible', 'a ring in another colour'],
    // The 390px icon button before it took the bar's height: y = -1.5, ring 4px outside it.
    [[ring({ ring: { top: -5.5, left: 125, bottom: 57.5, right: 181 }, viewport: { width: 390, height: 900 } })], 'off the viewport at the top edge', 'a ring above the viewport'],
    [[ring({ ring: { top: 10, left: 380, bottom: 58, right: 394 }, viewport: { width: 390, height: 900 } })], 'at the right edge', 'a ring past the right edge'],
    [[ring({ layers: [{ background: 'rgb(79, 220, 192)', opacity: '1' }] })], 'floor is 3:1', 'a ring on its own colour'],
    [[ring({ focusVisible: false })], 'without matching :focus-visible', 'keyboard focus that is not focus-visible'],
    [[ring({ colour: 'oklch(0.8 0.1 170)', expected: { ...expected, colour: 'oklch(0.8 0.1 170)' } })], 'could not be parsed', 'a colour the reader cannot parse'],
    [[], 'Tab never landed on a header control', 'a walk that measured nothing'],
    [[ring({ stops: [] })], 'never reached the search button', 'a walk that missed the search button'],
  ]
  for (const [samples, fragment, description] of cases) {
    const { problems } = judge(samples)
    if (!problems.some((problem) => problem.includes(fragment))) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(problems)}`)
    }
  }
  // A ring drawn inside a control that fills the bar is the repair, and must not read as clipped.
  if (judge([ring({ ring: { top: 2, left: 2, bottom: 50, right: 46 } })]).problems.length !== 0) {
    throw new Error('Layout check self-test failed: a ring drawn inside its control was rejected')
  }
  // Every width the pass walks has its list, and a walk that reached only the search button — the
  // negative control, everything else out of the Tab order — fails by name at each of them.
  for (const width of FOCUS_RING_WIDTHS) {
    const required = FOCUS_RING_STOPS[width]
    if (!required?.some(([name]) => name === 'search button')) {
      throw new Error(`Layout check self-test failed: ${width}px has no list of controls the walk must reach`)
    }
    const all = required.map(([name]) => ring({ stops: [name] }))
    if (judge(all, required).problems.length !== 0) {
      throw new Error(`Layout check self-test failed: a full ${width}px walk was judged ${JSON.stringify(judge(all, required).problems)}`)
    }
    const missed = judge([ring()], required).problems.filter((problem) => problem.startsWith('Tab never reached'))
    if (missed.length !== required.length - 1) {
      throw new Error(`Layout check self-test failed: a search-only walk at ${width}px was judged ${JSON.stringify(missed)}`)
    }
  }
  // Each social link is its own stop: a walk that reached Telegram and not X — X out of the Tab
  // order — fails by X's name, and only by it.
  const wide = FOCUS_RING_STOPS[1440]
  const withoutX = judge(wide.filter(([name]) => name !== 'X link').map(([name]) => ring({ stops: [name] })), wide).problems
  if (withoutX.length !== 1 || !withoutX[0].includes('Tab never reached the X link')) {
    throw new Error(`Layout check self-test failed: a 1440px walk that missed X was judged ${JSON.stringify(withoutX)}`)
  }
  expectFailure(() => judgeFocusRings([ring()], []), 'needs the controls the walk must reach', 'a walk with nothing required')
}

/**
 * Which stops the focus collector says a control is, against a stand-in document: the social links
 * by address, written any way that resolves to it. Codex's probe is X at https://X.COM:443/….
 */
function selfTestFocusStops() {
  const wide = FOCUS_RING_STOPS[1440]
  const stopsOf = (href) => {
    const link = {
      tagName: 'A',
      classList: ['VPSocialLink'],
      textContent: '',
      parentElement: null,
      getAttribute: (name) => ({ href, 'aria-label': 'X' })[name] ?? null,
      matches: (selector) => selector === '.VPNavBarSocialLinks .VPSocialLink' || selector === ':focus-visible',
      closest: () => link,
      getBoundingClientRect: () => ({ top: 10, left: 1300, bottom: 50, right: 1340 }),
    }
    const saved = { document: globalThis.document, getComputedStyle: globalThis.getComputedStyle, innerWidth: globalThis.innerWidth, innerHeight: globalThis.innerHeight }
    Object.assign(globalThis, {
      document: {
        activeElement: link,
        baseURI: 'https://docs.antidrain.me/ru/quick-start/',
        body: { appendChild: () => {} },
        documentElement: {},
        createElement: () => ({ style: {}, remove: () => {} }),
      },
      getComputedStyle: () => ({ outlineStyle: 'solid', outlineWidth: '2px', outlineColor: 'rgb(79, 220, 192)', outlineOffset: '2px', backgroundColor: 'rgb(12, 13, 16)', opacity: '1' }),
      innerWidth: 1440,
      innerHeight: 900,
    })
    try {
      return collectFocusRingSample(FOCUS_RING_REGION, wide).stops
    } finally {
      Object.assign(globalThis, saved)
    }
  }
  for (const [href, want, description] of [
    [SOCIAL_URLS.x, ['X link'], 'X as config.ts writes it'],
    [SOCIAL_URLS.x.replace('x.com', 'X.COM:443'), ['X link'], 'X with a capitalised host and the default port'],
    [SOCIAL_URLS.telegram, ['Telegram link'], 'Telegram'],
    ['https://x.com/someone-else', [], 'another address'],
    [null, [], 'a link with no href'],
  ]) {
    const stops = stopsOf(href)
    if (JSON.stringify(stops) !== JSON.stringify(want)) {
      throw new Error(`Layout check self-test failed: the focus collector read ${description} as ${JSON.stringify(stops)}, not ${JSON.stringify(want)}`)
    }
  }
}

/**
 * The read at rest, against a stand-in document: the freeze is in the page when the ring is read,
 * and gone once a frame has passed — a read without it would measure a ring mid-transition, and a
 * freeze left behind would stop every transition the rest of the walk and the page go on to use.
 */
async function selfTestReadRingAtRest() {
  const events = []
  const head = []
  const frames = []
  const saved = { document: globalThis.document, requestAnimationFrame: globalThis.requestAnimationFrame }
  globalThis.document = {
    head: { appendChild: (node) => { head.push(node); events.push('freeze added') } },
    createElement: () => {
      const node = { attributes: {}, setAttribute: (name, value) => { node.attributes[name] = value }, textContent: '' }
      node.remove = () => { head.splice(head.indexOf(node), 1); events.push('freeze removed') }
      return node
    },
  }
  globalThis.requestAnimationFrame = (callback) => { frames.push(callback); events.push('frame requested') }
  const collect = (regionSelector, stops) => {
    const frozen = head.some((node) => node.textContent === FREEZE_MOTION_CSS)
    events.push(frozen ? 'read while frozen' : 'read while moving')
    return { regionSelector, stops }
  }
  try {
    const reading = readRingAtRest(collect, FOCUS_RING_REGION, FOCUS_RING_STOPS[1440], FREEZE_MOTION_CSS)
    // Nothing is taken away before the frame comes.
    await new Promise((resolve) => setImmediate(resolve))
    if (head.length !== 1) throw new Error(`Layout check self-test failed: the freeze was gone before the frame — ${JSON.stringify(events)}`)
    for (const frame of frames.splice(0)) frame()
    const sample = await reading
    const want = ['freeze added', 'read while frozen', 'frame requested', 'freeze removed']
    if (JSON.stringify(events) !== JSON.stringify(want) || head.length !== 0 || sample.regionSelector !== FOCUS_RING_REGION) {
      throw new Error(`Layout check self-test failed: the ring was read at rest as ${JSON.stringify(events)}, not ${JSON.stringify(want)}`)
    }
  } finally {
    Object.assign(globalThis, saved)
  }
  if (!/transition: none !important/.test(FREEZE_MOTION_CSS) || !/animation: none !important/.test(FREEZE_MOTION_CSS) || !FREEZE_MOTION_CSS.includes('::before')) {
    throw new Error(`Layout check self-test failed: the freeze does not stop transitions and animations everywhere — ${FREEZE_MOTION_CSS}`)
  }
}

function expectFailure(handler, expectedFragment, description) {
  try {
    handler()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (!message.includes(expectedFragment)) {
      throw new Error(
        `Layout check self-test failed: ${description} reported ${JSON.stringify(message)}`,
      )
    }

    return
  }

  throw new Error(`Layout check self-test failed: ${description} was accepted`)
}

async function expectRejection(promise, expectedFragment, description) {
  try {
    await promise
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.includes(expectedFragment)) {
      throw new Error(`Layout check self-test failed: ${description} reported ${JSON.stringify(message)}`)
    }
    return
  }
  throw new Error(`Layout check self-test failed: ${description} was accepted`)
}

/** A promise the self-test resolves by hand, so the pool's scheduling is observable without timers. */
const deferred = () => {
  let resolveIt
  let rejectIt
  const promise = new Promise((resolveFn, rejectFn) => {
    resolveIt = resolveFn
    rejectIt = rejectFn
  })
  return { promise, resolve: resolveIt, reject: rejectIt }
}

/** Lets every queued promise callback run. */
const drainMicrotasks = () => new Promise((settle) => setImmediate(settle))

/**
 * The pool's contract, proved with hand-resolved promises rather than a browser: bounded, ordered by
 * item, counted by completion, and stopped — promptly — by the first failure.
 */
async function selfTestPool() {
  const gates = [0, 1, 2, 3, 4].map(() => deferred())
  const started = []
  let active = 0
  let peak = 0
  const pool = runPool([0, 1, 2, 3, 4], 2, async (item) => {
    started.push(item)
    active++
    peak = Math.max(peak, active)
    const value = await gates[item].promise
    active--
    return value
  })
  await drainMicrotasks()
  if (started.join() !== '0,1') {
    throw new Error(`Layout check self-test failed: a pool of two started ${started.join()} at once`)
  }
  // Finish out of order; the results must still come back in item order.
  gates[1].resolve('b')
  await drainMicrotasks()
  gates[0].resolve('a')
  await drainMicrotasks()
  gates[3].resolve('d')
  gates[2].resolve('c')
  await drainMicrotasks()
  gates[4].resolve('e')
  const ordered = await pool
  if (ordered.join() !== 'a,b,c,d,e') {
    throw new Error(`Layout check self-test failed: the pool returned ${ordered.join()} — completion order leaked`)
  }
  if (peak !== 2) {
    throw new Error(`Layout check self-test failed: a pool of two ran ${peak} tasks at once`)
  }

  // The first failure stops the pool at once, even with a task still running that never finishes,
  // and nothing further is started.
  const stuck = deferred()
  const touched = []
  const inFlight = new Set()
  const failing = runPool([0, 1, 2, 3], 2, async (item) => {
    touched.push(item)
    if (item === 0) return stuck.promise
    throw new Error('task 1 broke')
  }, inFlight)
  await expectRejection(failing, 'task 1 broke', 'a pool whose task failed')
  await drainMicrotasks()
  if (touched.join() !== '0,1') {
    throw new Error(`Layout check self-test failed: work started after a failure — ${touched.join()}`)
  }
  if (inFlight.size !== 1) {
    throw new Error('Layout check self-test failed: the still-running task is not visible for teardown')
  }
  // A task that fails after the pool has already rejected is handled, not an unhandled rejection.
  stuck.reject(new Error('browser closed under a running task'))
  await drainMicrotasks()
  if (inFlight.size !== 0) {
    throw new Error('Layout check self-test failed: a settled task stayed in flight')
  }

  if ((await runPool([], 3, async () => 'x')).length !== 0) {
    throw new Error('Layout check self-test failed: an empty plan did not resolve empty')
  }
  await expectRejection(runPool([1], 0, async () => 1), 'concurrency must be a positive integer', 'a pool of zero')
}

/**
 * Pure by construction: this gate needs a build and a browser, and neither
 * belongs in a one-second loop. So the self-test exercises the decisions —
 * URL resolution order, page selection, the plan and its tally, the pool, the
 * teardown verdict, and the lines about what was skipped — and never opens a
 * page. The browser half of the teardown guarantee is the probe every real run
 * starts with.
 */
/**
 * The compositing and the verdict, on numbers that can be checked by hand. The first case is the
 * defect itself: VitePress's 50% excerpt fade over the light dialog, which no colour survives.
 */
function selfTestSearchDialogVerdict() {
  const white = { background: 'rgb(255, 255, 255)', opacity: '1' }
  const clear = { background: 'rgba(0, 0, 0, 0)', opacity: '1' }
  const faded = { background: 'rgba(0, 0, 0, 0)', opacity: '0.5' }
  const text = (colour, layers, extra = {}) =>
    ({ kind: 'text', text: 'sample', where: 'test', colour, fontSize: 16, fontWeight: 400, layers, ...extra })

  const half = compositePixel(
    [{ background: { r: 255, g: 255, b: 255, a: 1 }, opacity: 1 }, { background: { r: 0, g: 0, b: 0, a: 0 }, opacity: 0.5 }],
    { r: 0, g: 0, b: 0, a: 1 },
  )
  if (Math.round(half.text.r) !== 128 || half.ground.r !== 255) {
    throw new Error(`Layout check self-test failed: black at 50% over white composed to ${JSON.stringify(half)}`)
  }
  const fadedBlack = judgeSearchDialog([text('rgb(0, 0, 0)', [white, faded])])
  if (fadedBlack.problems.length !== 1 || !fadedBlack.problems[0].includes('3.95:1')) {
    throw new Error(`Layout check self-test failed: black text under a 50% group was ${JSON.stringify(fadedBlack)}`)
  }
  if (judgeSearchDialog([text('rgb(0, 0, 0)', [white, clear])]).problems.length !== 0) {
    throw new Error('Layout check self-test failed: black on white failed')
  }
  // The fade has to be read from any ancestor, not just the element holding the text.
  const deep = judgeSearchDialog([text('rgb(0, 0, 0)', [white, faded, clear, clear])])
  if (deep.problems.length !== 1) throw new Error('Layout check self-test failed: an ancestor\'s opacity was ignored')
  // A translucent text colour is composed too: black at 0.5 alpha is the same grey.
  if (!judgeSearchDialog([text('rgba(0, 0, 0, 0.5)', [white])]).problems[0]?.includes('3.95:1')) {
    throw new Error('Layout check self-test failed: a translucent text colour was read as opaque')
  }
  // Large text has the 3:1 floor, and only large text.
  const grey = 'rgb(130, 130, 130)' // 3.84:1 on white
  if (judgeSearchDialog([text(grey, [white], { fontSize: 24 })]).problems.length !== 0) {
    throw new Error('Layout check self-test failed: 24px text was held to the 4.5 floor')
  }
  if (judgeSearchDialog([text(grey, [white], { fontSize: 19, fontWeight: 700 })]).problems.length !== 0) {
    throw new Error('Layout check self-test failed: 19px bold text was held to the 4.5 floor')
  }
  if (judgeSearchDialog([text(grey, [white], { fontSize: 19, fontWeight: 400 })]).problems.length !== 1) {
    throw new Error('Layout check self-test failed: 19px regular text got the large-text floor')
  }
  // Distinct backgrounds: white copy on a black card over a white page. Read with its own layers it
  // is 21:1; a compositor that dropped the layers' backgrounds would put it on the white canvas.
  const black = { background: 'rgb(0, 0, 0)', opacity: '1' }
  if (judgeSearchDialog([text('rgb(255, 255, 255)', [white, black])]).problems.length !== 0) {
    throw new Error('Layout check self-test failed: white copy on a black card was measured on something else')
  }
  if (judgeSearchDialog([text('rgb(0, 0, 0)', [white, black])]).problems.length !== 1) {
    throw new Error('Layout check self-test failed: black copy on a black card passed')
  }

  // A boundary: four sides read as computed, each measured against the pixel inside it and the pixel
  // outside it. Here the inside is a black card and the outside the white page, so the two
  // neighbours disagree and a check that read only one of them misses half of these.
  const solid = (colour, over = {}) =>
    BORDER_SIDES.map((side) => ({ side, style: 'solid', width: '2px', colour, ...over[side] }))
  const border = (sides, { inside = [white, black], outside = [white], layers = inside } = {}) => ({
    kind: 'boundary', what: 'border', sides, layers,
    against: [{ what: 'inside', layers: inside }, { what: 'outside', layers: outside }],
  })
  const verdictOn = (sample) => judgeSearchDialog([sample]).problems
  // #4d4d4d: 8.45:1 on white, 2.48:1 on black — lost against the card inside it only.
  const lostInside = verdictOn(border(solid('rgb(77, 77, 77)')))
  if (lostInside.length !== 4 || !lostInside.every((p) => p.includes('against inside: 2.48:1'))) {
    throw new Error(`Layout check self-test failed: a border lost against its inside read ${JSON.stringify(lostInside)}`)
  }
  // #b3b3b3: 10.02:1 on black, 2.10:1 on white — lost against the page outside it only.
  const lostOutside = verdictOn(border(solid('rgb(179, 179, 179)')))
  if (lostOutside.length !== 4 || !lostOutside.every((p) => p.includes('against outside: 2.10:1'))) {
    throw new Error(`Layout check self-test failed: a border lost against its outside read ${JSON.stringify(lostOutside)}`)
  }
  // The 3:1 floor, from both sides: #909090 is 3.19:1 on white and passes, #9a9a9a is 2.81:1 and
  // fails. A floor of 2 accepts the second; a floor of 4.5 rejects the first.
  const onWhite = { inside: [white], outside: [white] }
  if (verdictOn(border(solid('rgb(144, 144, 144)'), onWhite)).length !== 0) {
    throw new Error('Layout check self-test failed: a 3.19:1 border was held to more than 3:1')
  }
  if (verdictOn(border(solid('rgb(154, 154, 154)'), onWhite)).length !== 8) {
    throw new Error('Layout check self-test failed: a 2.81:1 border was accepted as a control boundary')
  }
  if (verdictOn(border(solid('rgba(0, 0, 0, 0.2)'), onWhite)).length !== 8) {
    throw new Error('Layout check self-test failed: a 20% border was accepted as a control boundary')
  }
  // A faded group fades the border too: #5a5a5a in a 30% group over white is no boundary at all.
  const fadedGroup = { inside: [white, { background: 'rgba(0, 0, 0, 0)', opacity: '0.3' }], outside: [white] }
  if (verdictOn(border(solid('rgb(90, 90, 90)'), fadedGroup)).length === 0) {
    throw new Error('Layout check self-test failed: a border inside a 30% group was read at full strength')
  }
  // A border that is not drawn marks nothing, whatever colour it computes to.
  const black4 = solid('rgb(0, 0, 0)')
  if (verdictOn(border(black4, onWhite)).length !== 0) throw new Error('Layout check self-test failed: a black border on white failed')
  for (const [what, over, fragment] of [
    ['a side with style none', { bottom: { style: 'none' } }, 'border (bottom) is not drawn — style none'],
    ['a side with style hidden', { left: { style: 'hidden' } }, 'border (left) is not drawn — style hidden'],
    ['a side 0px wide', { right: { width: '0px' } }, 'border (right) is not drawn — style solid, width 0px'],
  ]) {
    const problems = verdictOn(border(solid('rgb(0, 0, 0)', over), onWhite))
    if (problems.length !== 1 || !problems[0].includes(fragment)) {
      throw new Error(`Layout check self-test failed: ${what} read ${JSON.stringify(problems)}`)
    }
  }
  if (!verdictOn({ ...border(black4, onWhite), sides: black4.slice(0, 1) })[0]?.includes('four sides were not read')) {
    throw new Error('Layout check self-test failed: a boundary with one side read was measured')
  }

  // The side reader the page runs, on a style whose bottom differs from its top in every longhand.
  // A reader that took the top side for all four reports a solid black bottom here.
  const fixtureStyle = {
    borderTopStyle: 'solid', borderTopWidth: '2px', borderTopColor: 'rgb(0, 0, 0)',
    borderRightStyle: 'solid', borderRightWidth: '2px', borderRightColor: 'rgb(0, 0, 0)',
    borderBottomStyle: 'dashed', borderBottomWidth: '3px', borderBottomColor: 'rgb(255, 255, 255)',
    borderLeftStyle: 'solid', borderLeftWidth: '2px', borderLeftColor: 'rgb(0, 0, 0)',
  }
  const sides = readBorderSides(fixtureStyle)
  const bottom = sides.find((entry) => entry.side === 'bottom')
  if (sides.map((entry) => entry.side).join() !== BORDER_SIDES.join() ||
      bottom?.colour !== 'rgb(255, 255, 255)' || bottom.style !== 'dashed' || bottom.width !== '3px') {
    throw new Error(`Layout check self-test failed: the side reader read ${JSON.stringify(sides)}`)
  }
  // And through the verdict: a white bottom on a white page is the one side lost, at 1:1.
  const lostBottom = verdictOn(border(sides, onWhite))
  if (lostBottom.length !== 2 || !lostBottom.every((p) => p.startsWith('border (bottom)') && p.includes('1.00:1'))) {
    throw new Error(`Layout check self-test failed: a white bottom side on white read ${JSON.stringify(lostBottom)}`)
  }

  // Coverage is what was measured, not what the DOM holds.
  const reached = {
    fadedExcerptTexts: 3, selectedTexts: 2, selectedRendered: true,
    searchInputRendered: true, searchInputFocused: true, focusedFieldRendered: true,
  }
  if (searchDialogCoverageProblems({ measured: reached }).length !== 0) {
    throw new Error('Layout check self-test failed: a dialog that reached every state was refused')
  }
  for (const [what, gap, fragment] of [
    ['no excerpt text measured', { fadedExcerptTexts: 0 }, 'no text of an unselected excerpt was measured'],
    ['the selected result hidden', { selectedRendered: false }, 'no selected result is rendered'],
    ['the selected result empty', { selectedTexts: 0 }, 'no text of the selected result was measured'],
    ['the field without focus', { focusedFieldRendered: false }, 'the search field is not rendered with focus'],
    ['the input hidden', { searchInputRendered: false }, 'the search input is not rendered'],
    ['focus on a button beside the input', { searchInputFocused: false }, 'the search input itself does not hold focus'],
  ]) {
    const problems = searchDialogCoverageProblems({ measured: { ...reached, ...gap } })
    if (problems.length !== 1 || !problems[0].includes(fragment)) {
      throw new Error(`Layout check self-test failed: ${what} read ${JSON.stringify(problems)}`)
    }
  }
  if (!searchDialogCoverageProblems({ missing: '.VPLocalSearchBox' })[0]?.includes('did not open')) {
    throw new Error('Layout check self-test failed: a dialog that never opened was not reported')
  }

  // Unreadable is a failure, never a skipped sample.
  for (const [what, sample] of [
    ['an oklch() text colour', text('oklch(0.5 0.1 180)', [white])],
    ['an unreadable background', text('rgb(0, 0, 0)', [{ background: 'lab(50 0 0)', opacity: '1' }])],
    ['a missing opacity', text('rgb(0, 0, 0)', [{ background: 'rgb(255, 255, 255)', opacity: 'x' }])],
  ]) {
    const verdict = judgeSearchDialog([sample])
    if (verdict.problems.length !== 1 || !verdict.problems[0].includes('NOT measured')) {
      throw new Error(`Layout check self-test failed: ${what} was ${JSON.stringify(verdict.problems)}`)
    }
  }
  if (!judgeSearchDialog([]).problems[0]?.includes('no samples')) {
    throw new Error('Layout check self-test failed: an empty dialog passed')
  }
  if (parseComputedColour('color(srgb 1 0.5 0 / 50%)')?.a !== 0.5 || parseComputedColour('rgb(1, 2, 3)')?.b !== 3) {
    throw new Error('Layout check self-test failed: a computed colour was misread')
  }
}

/**
 * Sessions, on the real plan: every render lands in exactly one unit, the widths of one page in one
 * theme share a unit and nothing else does, the fixed passes keep a unit each, and the widths that
 * open the drawer run after the ones that leave the page alone. Then the pool's results, which come
 * back in unit order, go back to plan order.
 */
function selfTestSessions(gatePlan, gateUnits) {
  const seen = gateUnits.flatMap((unit) => unit.entries.map(({ index }) => index)).sort((a, b) => a - b)
  if (seen.length !== gatePlan.length || seen.some((index, position) => index !== position)) {
    throw new Error('Layout check self-test failed: the units do not hold every planned render exactly once')
  }
  const sessions = gateUnits.filter((unit) => unit.kind === 'layout-session')
  const sessionKeys = sessions.map(({ entries }) => `${entries[0].task.url} ${entries[0].task.theme}`)
  const distinctPages = new Set(gatePlan.filter((task) => task.kind === 'layout').map((task) => `${task.url} ${task.theme}`))
  if (new Set(sessionKeys).size !== sessionKeys.length || sessionKeys.length !== distinctPages.size) {
    throw new Error('Layout check self-test failed: a page in one theme is not exactly one session')
  }
  for (const { entries } of sessions) {
    const [{ task: first }] = entries
    if (entries.some(({ task }) => task.kind !== 'layout' || task.url !== first.url || task.theme !== first.theme)) {
      throw new Error(`Layout check self-test failed: the session for ${first.url} (${first.theme}) mixes pages, themes or passes`)
    }
  }
  if (gateUnits.some((unit) => unit.kind !== 'layout-session' && unit.entries.length !== 1)) {
    throw new Error('Layout check self-test failed: a fixed pass shares a unit with another render')
  }
  if (gateUnits.length >= gatePlan.length) {
    throw new Error('Layout check self-test failed: sharing a page load saved no load at all')
  }

  // The order widths run in: what leaves the page alone first, and nothing lost or invented.
  const order = sessionOrder(WIDTHS.map((width) => ({ width })))
  const firstDrawer = order.findIndex(({ width }) => width < HAMBURGER_BELOW)
  if (order.map(({ width }) => width).sort((a, b) => a - b).join() !== [...WIDTHS].sort((a, b) => a - b).join()) {
    throw new Error('Layout check self-test failed: the session order lost or invented a width')
  }
  if (firstDrawer !== -1 && order.slice(firstDrawer).some(({ width }) => width >= HAMBURGER_BELOW)) {
    throw new Error('Layout check self-test failed: a width that opens nothing runs after one that opens the drawer')
  }
  if (sessionOrder([{ width: 1440 }, { width: 1024 }]).map(({ width }) => width).join() !== '1440,1024') {
    throw new Error('Layout check self-test failed: the session order reshuffled widths that do not need it')
  }

  // Results come back per unit, in unit order, and go to the index each render has in the plan.
  const tasks = [
    { kind: 'layout', url: '/a/', theme: 'dark', width: 390 },
    { kind: 'layout', url: '/a/', theme: 'light', width: 390 },
    { kind: 'layout', url: '/a/', theme: 'dark', width: 1440 },
    { kind: 'reduced-motion', url: '/a/' },
    { kind: 'layout', url: '/a/', theme: 'light', width: 1440 },
  ]
  const units = planUnits(tasks)
  if (units.map((unit) => unit.entries.map(({ index }) => index).join('+')).join() !== '0+2,1+4,3') {
    throw new Error(`Layout check self-test failed: units were ${JSON.stringify(units.map((unit) => unit.entries.map(({ index }) => index)))}`)
  }
  const placed = resultsInPlanOrder(units, [['dark390', 'dark1440'], ['light390', 'light1440'], ['motion']], tasks.length)
  if (placed.join() !== 'dark390,light390,dark1440,motion,light1440') {
    throw new Error(`Layout check self-test failed: results were put back as ${placed.join()}`)
  }
  // A unit that returned too few results leaves a hole, which the run's own accounting reports.
  if (resultsInPlanOrder(units, [['dark390'], ['light390', 'light1440'], ['motion']], tasks.length)[2] !== undefined) {
    throw new Error('Layout check self-test failed: a missing result was filled in')
  }

  // The teardown probe has to be mid-run when its failure fires, which takes more units than it
  // has workers plus the one that fails — renders folded into one session would void it.
  if (planUnits(planProbeTasks()).length <= PROBE_FAIL_AFTER) {
    throw new Error('Layout check self-test failed: the teardown probe plans too few units to be mid-run')
  }
}

/** The readiness verdict: each thing a page can still be waiting for is named, and a ready one passes. */
function selfTestReadiness() {
  const ready = { mounted: true, fontsLoading: false, running: [], width: 390 }
  if (unreadyReason(ready, 390) !== null) {
    throw new Error(`Layout check self-test failed: a ready page was judged ${unreadyReason(ready, 390)}`)
  }
  for (const [state, width, fragment, description] of [
    [{ ...ready, mounted: false }, 390, 'has not mounted', 'a page the app has not taken over'],
    [{ ...ready, fontsLoading: true }, 390, 'fonts are still loading', 'a page still loading its fonts'],
    [{ ...ready, running: ['color on a'] }, 390, 'still animating: color on a', 'a page mid-transition'],
    [ready, 1440, 'viewport is 390px wide, not 1440px', 'a page not yet resized'],
  ]) {
    if (!unreadyReason(state, width)?.includes(fragment)) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${unreadyReason(state, width)}`)
    }
  }
}

async function runSelfTest() {
  // GitHub Pages' resolution order, which `vitepress preview` does not share.
  if (candidatePaths('/ru/faq/').join('|') !== 'ru/faq/index.html') {
    throw new Error(`Layout check self-test failed: directory URL resolved to ${candidatePaths('/ru/faq/')}`)
  }
  if (candidatePaths('/ru/faq').join('|') !== 'ru/faq|ru/faq.html|ru/faq/index.html') {
    throw new Error(`Layout check self-test failed: extensionless URL resolved to ${candidatePaths('/ru/faq')}`)
  }
  if (candidatePaths('/assets/a.css?v=1').join('|') !== 'assets/a.css|assets/a.css.html|assets/a.css/index.html') {
    throw new Error('Layout check self-test failed: the query string was not stripped')
  }

  // Every curated URL is a real page. This is the check that would have caught
  // a typo answering 404 while still counting as a passing render.
  assertGatePagesExist(GATE_PAGES, ALL_PAGE_URLS)
  expectFailure(
    () => assertGatePagesExist([{ url: '/ru/nope/', label: 'typo' }], ALL_PAGE_URLS),
    'GATE_PAGES names 1 URL(s) that pages.ts does not produce: /ru/nope/',
    'a curated URL with no page behind it',
  )

  // The browser choice, proved here rather than borrowed from the card renderer's self-test: this
  // gate measures, so it is this gate that must refuse to measure on a browser nobody asked for.
  // The case that matters is the middle one — it used to fall through to another binary and pass.
  const overridden = launchCandidates('/opt/my-chromium', () => true)
  if (overridden.length !== 1 || overridden[0].executablePath !== '/opt/my-chromium') {
    throw new Error(
      `Layout check self-test failed: an existing override resolved to ${JSON.stringify(overridden)}`,
    )
  }
  expectFailure(
    () => launchCandidates('/opt/gone', () => false),
    'PLAYWRIGHT_CHROMIUM_PATH points at /opt/gone, which does not exist',
    'an override naming a binary that is not there',
  )
  const fallbacks = launchCandidates(undefined, (path) => path === '/usr/bin/chromium')
  if (Object.keys(fallbacks[0] ?? {}).length !== 0) {
    throw new Error("Layout check self-test failed: Playwright's own browser is no longer tried first")
  }
  if (fallbacks.length !== 2 || fallbacks[1].executablePath !== '/usr/bin/chromium') {
    throw new Error(
      `Layout check self-test failed: system fallbacks resolved to ${JSON.stringify(fallbacks)}`,
    )
  }

  // What a sweep must keep, whatever widths it lists: a sweep that lost a theme, an extreme or its
  // axe passes would still "cover every page".
  for (const theme of THEMES) {
    const widths = SWEEP_DEPTH.widths[theme]
    if (!widths.includes(Math.min(...WIDTHS)) || !widths.includes(Math.max(...WIDTHS))) {
      throw new Error(`Layout check self-test failed: the sweep lost an extreme width in ${theme}`)
    }
    if (widths.some((width) => !WIDTHS.includes(width))) {
      throw new Error(`Layout check self-test failed: the sweep renders a ${theme} width the matrix does not know`)
    }
  }

  const gate = parseSelection([], GATE_PAGES)
  if (gate.mode !== 'gate' || !gate.withReducedMotion) {
    throw new Error(`Layout check self-test failed: a bare run selected ${JSON.stringify(gate.mode)}`)
  }
  if (!gate.withForcedColors) {
    throw new Error('Layout check self-test failed: the gate does not run the forced-colors pass')
  }
  // The gate renders every URL pages.ts produces, each once, and the ten layout types at full depth.
  if (gate.pages.map((p) => p.url).join() !== ALL_PAGE_URLS.join()) {
    throw new Error('Layout check self-test failed: the gate does not render exactly the URLs pages.ts produces')
  }
  const fullOnGate = gate.pages.filter((p) => p.depth === FULL_DEPTH).map((p) => p.url)
  if (fullOnGate.length !== GATE_PAGES.length || GATE_PAGES.some(({ url }) => !fullOnGate.includes(url))) {
    throw new Error('Layout check self-test failed: a layout type lost its full depth on the gate')
  }
  if (parseSelection([ALL_FLAG], GATE_PAGES).pages.length !== ALL_PAGE_URLS.length) {
    throw new Error('Layout check self-test failed: --all is not the full gate')
  }

  // The tally has two derivations — arithmetic over the selection and enumeration of the plan — and
  // the run refuses to start when they disagree. Neither is checked against a number written here:
  // that would only restate the matrix.
  const gatePlan = planTasks(gate)
  if (plannedRenders(gate) !== gatePlan.length) {
    throw new Error(
      `Layout check self-test failed: the gate plans ${gatePlan.length} renders ` +
        `(arithmetic says ${plannedRenders(gate)})`,
    )
  }
  // axe at least once per theme on every page, swept or not.
  for (const url of ALL_PAGE_URLS) {
    for (const theme of THEMES) {
      if (!gatePlan.some((task) => task.url === url && task.theme === theme && task.axe)) {
        throw new Error(`Layout check self-test failed: ${url} gets no axe pass in ${theme}`)
      }
    }
  }
  // Plan order is page, then theme, then width — the order findings print in — and the fixed passes
  // come after every layout render.
  const rank = (task) => [ALL_PAGE_URLS.indexOf(task.url), THEMES.indexOf(task.theme), WIDTHS.indexOf(task.width)]
  const layoutPlan = gatePlan.filter((task) => task.kind === 'layout')
  layoutPlan.slice(1).forEach((task, index) => {
    const before = rank(layoutPlan[index])
    const after = rank(task)
    const at = before.findIndex((value, position) => value !== after[position])
    if (at === -1 || before[at] > after[at]) {
      throw new Error(`Layout check self-test failed: plan order is not page, theme, width at ${JSON.stringify(after)}`)
    }
  })
  if (gatePlan.slice(layoutPlan.length).some((task) => task.kind === 'layout')) {
    throw new Error('Layout check self-test failed: a fixed pass is planned before a layout render')
  }
  const ofKind = (kind) => gatePlan.filter((task) => task.kind === kind)
  for (const [kind, selected] of [
    ['reduced-motion', gate.withReducedMotion],
    ['forced-colors', gate.withForcedColors],
    ['search-dialog', gate.withSearchDialog],
    ['focus-ring', gate.withFocusRing],
  ]) {
    if (!selected || ofKind(kind).length === 0) {
      throw new Error(`Layout check self-test failed: the gate does not run the ${kind} pass`)
    }
  }
  // Both palettes, for the passes whose subject is themed.
  for (const kind of ['forced-colors', 'search-dialog', 'focus-ring']) {
    if (THEMES.some((theme) => !ofKind(kind).some((task) => task.theme === theme))) {
      throw new Error(`Layout check self-test failed: the ${kind} pass does not cover both themes`)
    }
  }
  // The focus-ring pass needs the narrow header — the hamburger and the icon search button exist only
  // there.
  if (!ofKind('focus-ring').some((task) => task.width < HAMBURGER_BELOW)) {
    throw new Error('Layout check self-test failed: the focus-ring pass never sees the narrow header')
  }
  // The fixed passes have to be countable independently, or a forced-colours pass that stopped
  // running would be absorbed by the page arithmetic.
  const fixedOnly = { pages: [], withReducedMotion: true, withForcedColors: true, withSearchDialog: true, withFocusRing: true }
  if (plannedRenders(fixedOnly) === 0 || plannedRenders(fixedOnly) !== gatePlan.length - layoutPlan.length) {
    throw new Error('Layout check self-test failed: the fixed passes are not counted apart from the pages')
  }
  const gateUnits = planUnits(gatePlan)
  for (const unit of gateUnits) {
    if (!UNIT_KINDS.includes(unit.kind)) throw new Error(`Layout check self-test failed: no runner for a ${unit.kind} unit`)
  }
  selfTestSessions(gatePlan, gateUnits)

  const targeted = parseSelection([CHANGED_FLAG, 'docs/ru/glossary.md'], GATE_PAGES)
  if (targeted.mode !== 'targeted' || targeted.pages.length !== 1) {
    throw new Error(`Layout check self-test failed: --changed selected ${JSON.stringify(targeted.pages)}`)
  }
  if (targeted.pages[0].url !== '/ru/glossary/' || targeted.withReducedMotion) {
    throw new Error('Layout check self-test failed: a targeted run kept the reduced-motion pass')
  }
  if (targeted.withForcedColors) {
    throw new Error('Layout check self-test failed: a targeted run kept the forced-colors pass')
  }
  if (targeted.withSearchDialog) {
    throw new Error('Layout check self-test failed: a targeted run kept the search-dialog pass')
  }
  if (targeted.withFocusRing) {
    throw new Error('Layout check self-test failed: a targeted run kept the focus-ring pass')
  }
  // Narrowing pages never narrows checks: a page the gate only sweeps gets full depth when named.
  if (!targeted.pages.every((page) => page.depth === FULL_DEPTH) || planTasks(targeted).length !== plannedRenders(targeted)) {
    throw new Error('Layout check self-test failed: a targeted page is not planned at full depth')
  }
  // A gate page keeps its curated label rather than becoming anonymous.
  if (parseSelection([PAGE_FLAG, '/ru/quick-start/'], GATE_PAGES).pages[0].label !== 'RU screenshots') {
    throw new Error('Layout check self-test failed: a targeted gate page lost its label')
  }
  // Two flags, several values, and a duplicate that must collapse.
  const many = parseSelection(
    [PAGE_FLAG, '/ru/faq/', '/en/faq/', CHANGED_FLAG, 'docs/ru/faq.md'],
    GATE_PAGES,
  )
  if (many.pages.length !== 2) {
    throw new Error(`Layout check self-test failed: expected two distinct pages, got ${many.pages.length}`)
  }

  // The safety direction: something that is not a page escalates to the gate.
  const escalated = parseSelection([CHANGED_FLAG, 'docs/.vitepress/theme/tokens.css'], GATE_PAGES)
  if (escalated.mode !== 'escalated' || escalated.pages.length !== ALL_PAGE_URLS.length || !escalated.withReducedMotion) {
    throw new Error('Layout check self-test failed: a theme change did not escalate to the full gate')
  }
  // tokens.css is where the forced-colours palette and its fixes live, so the one change most
  // likely to break that pass must be the change that runs it.
  if (!escalated.withForcedColors) {
    throw new Error('Layout check self-test failed: a tokens.css change did not run the forced-colors pass')
  }
  // prose.css is where the dialog's fixes live, and it escalates the same way.
  if (!parseSelection([CHANGED_FLAG, 'docs/.vitepress/theme/prose.css'], GATE_PAGES).withSearchDialog) {
    throw new Error('Layout check self-test failed: a prose.css change did not run the search-dialog pass')
  }
  // base.css is where the ring rules live, so a change there has to run the pass that reads them.
  if (!parseSelection([CHANGED_FLAG, 'docs/.vitepress/theme/base.css'], GATE_PAGES).withFocusRing) {
    throw new Error('Layout check self-test failed: a base.css change did not run the focus-ring pass')
  }
  const mixed = parseSelection([CHANGED_FLAG, 'docs/ru/faq.md', 'docs/.vitepress/theme/base.css'], GATE_PAGES)
  if (mixed.mode !== 'escalated' || mixed.pages.length !== ALL_PAGE_URLS.length) {
    throw new Error('Layout check self-test failed: a mixed diff narrowed the run')
  }

  expectFailure(
    () => parseSelection([PAGE_FLAG, 'docs/ru/nope.md'], GATE_PAGES),
    '--page docs/ru/nope.md is not a page',
    'a --page value that names nothing',
  )
  expectFailure(
    () => parseSelection([PAGE_FLAG], GATE_PAGES),
    '--page needs at least one page or path',
    'a selector with no value',
  )

  // How many at once. The value after the flag is not a page, so it must not read as one either.
  if (parseConcurrency([CONCURRENCY_FLAG, '1']) !== 1) {
    throw new Error('Layout check self-test failed: --concurrency did not parse')
  }
  if (parseSelection([CONCURRENCY_FLAG, '3'], GATE_PAGES).mode !== 'gate') {
    throw new Error('Layout check self-test failed: --concurrency alone narrowed the gate')
  }
  expectFailure(() => parseConcurrency([CONCURRENCY_FLAG, '0']), '--concurrency needs a whole number', 'zero workers')
  expectFailure(() => parseConcurrency([CONCURRENCY_FLAG, '2.5']), 'got 2.5', 'a fractional worker count')
  expectFailure(() => parseConcurrency([CONCURRENCY_FLAG, `${MAX_CONCURRENCY + 1}`]), 'from 1 to', 'too many workers')
  expectFailure(() => parseConcurrency([CONCURRENCY_FLAG]), 'got nothing', 'a --concurrency with no value')

  // What the gate says it did not do: nothing unrendered any more, but the sweep's missing widths.
  const gateLines = notCoveredLines(gate, { gatePages: GATE_PAGES, allPageUrls: ALL_PAGE_URLS })
  const sweptCount = ALL_PAGE_URLS.length - GATE_PAGES.length
  if (!gateLines.some((l) => l.includes(`NOT at full depth: ${sweptCount} of the ${ALL_PAGE_URLS.length} page URLs`) && l.includes(`never at dark ${FULL_DEPTH.widths.dark.filter((width) => !SWEEP_DEPTH.widths.dark.includes(width)).join('/')}`))) {
    throw new Error(`Layout check self-test failed: the gate did not name its sweep — ${gateLines.join(' / ')}`)
  }
  if (gateLines.some((l) => l.startsWith('NOT covered:'))) {
    throw new Error('Layout check self-test failed: the gate claims to leave a page URL unrendered')
  }
  const targetedLines = notCoveredLines(targeted, { gatePages: GATE_PAGES, allPageUrls: ALL_PAGE_URLS })
  if (!targetedLines.some((l) => l.includes('a targeted run is NOT the gate'))) {
    throw new Error('Layout check self-test failed: a targeted run did not disclaim itself')
  }
  if (!targetedLines.some((l) => l.includes(`NOT covered: ${ALL_PAGE_URLS.length - 1} of the ${ALL_PAGE_URLS.length} page URLs`))) {
    throw new Error('Layout check self-test failed: a targeted run did not count the pages it left out')
  }
  if (targetedLines.some((l) => l.includes('NOT at full depth'))) {
    throw new Error('Layout check self-test failed: a targeted page was reported at sweep depth')
  }
  if (!targetedLines.some((l) => l.includes('prefers-reduced-motion') && l.includes('Both themes ARE covered'))) {
    throw new Error('Layout check self-test failed: the skipped pass is not named exactly')
  }
  if (!targetedLines.some((l) => l.includes('forced-colors pass') && l.includes('decoded pixels'))) {
    throw new Error('Layout check self-test failed: the skipped forced-colors pass is not named exactly')
  }
  if (!targetedLines.some((l) => l.includes('search-dialog pass') && l.includes('composited'))) {
    throw new Error('Layout check self-test failed: the skipped search-dialog pass is not named exactly')
  }
  if (gateLines.some((l) => l.includes('search-dialog pass'))) {
    throw new Error('Layout check self-test failed: the gate claims to skip the search-dialog pass')
  }
  if (!targetedLines.some((l) => l.includes('focus-ring pass') && l.includes('by keyboard'))) {
    throw new Error('Layout check self-test failed: the skipped focus-ring pass is not named exactly')
  }
  if (gateLines.some((l) => l.includes('focus-ring pass'))) {
    throw new Error('Layout check self-test failed: the gate claims to skip the focus-ring pass')
  }

  selfTestReadiness()
  selfTestSearchDialogVerdict()
  selfTestFocusRingVerdict()
  await selfTestReadRingAtRest()
  selfTestFocusStops()
  selfTestHeadingAnchors()
  selfTestSpokenLabels()
  selfTestCollectLabelContract()
  selfTestCollectChromeText()
  selfTestChromePlaceNames()

  // The forced-colours verdict. The numbers are the ones measured on this repository's own header
  // CTA before and after the tokens.css fix — 3 while the label was lost, 241 once repaired — plus
  // the boundary, because a floor that is off by one is a floor nobody can reason about.
  const lost = lostLabels([
    { what: 'header CTA', colours: 3 },
    { what: 'sidebar label', colours: 330 },
  ])
  if (lost.length !== 1 || lost[0].what !== 'header CTA') {
    throw new Error(`Layout check self-test failed: the backplate verdict picked ${JSON.stringify(lost)}`)
  }
  if (lostLabels([{ what: 'repaired CTA', colours: 241 }]).length !== 0) {
    throw new Error('Layout check self-test failed: a repaired label still read as lost')
  }
  if (lostLabels([{ what: 'at the floor', colours: READABLE_LABEL_COLOUR_FLOOR }]).length !== 0) {
    throw new Error('Layout check self-test failed: exactly the floor counts as lost')
  }
  if (lostLabels([{ what: 'below the floor', colours: READABLE_LABEL_COLOUR_FLOOR - 1 }]).length !== 1) {
    throw new Error('Layout check self-test failed: one below the floor does not count as lost')
  }
  // A flat fill is the shape of this defect, and it must never be read as "nothing to measure".
  if (lostLabels([{ what: 'a single flat colour', colours: 1 }]).length !== 1) {
    throw new Error('Layout check self-test failed: a completely flat crop did not read as lost')
  }

  // The masked glyphs. A glyph rewritten to the page's own colour is the defect; one in its own
  // ink is fine; and an ink that is some other system colour is wrong as well.
  const inks = { CanvasText: 'rgb(255, 255, 255)', LinkText: 'rgb(158, 158, 255)' }
  const wrong = wrongGlyphInks(
    [
      { what: 'lens', ink: 'CanvasText', fill: 'rgb(255, 255, 255)' },
      { what: 'sun', ink: 'CanvasText', fill: 'rgb(0, 0, 0)' },
      { what: 'CTA arrow', ink: 'LinkText', fill: 'rgb(255, 255, 255)' },
      { what: 'external arrow', ink: 'LinkText', fill: 'rgb(158, 158, 255)' },
      { what: 'transparent glyph', ink: 'CanvasText', fill: 'rgb(255, 255, 255)', opacity: 0 },
      { what: 'unmasked glyph', ink: 'CanvasText', fill: 'rgb(255, 255, 255)', mask: 'none' },
    ],
    inks,
  )
  if (wrong.map((g) => g.what).join() !== 'sun,CTA arrow,transparent glyph,unmasked glyph') {
    throw new Error(`Layout check self-test failed: the glyph verdict picked ${JSON.stringify(wrong)}`)
  }

  // --vp-nav-height: whole pixels that equal the bar and the token tier, and nothing VitePress's parseInt cannot read.
  for (const [probe, fragment, description] of [
    [{ raw: 'calc(var(--control-height-xl) + var(--spacing-xs))', rendered: 52, expected: 52 }, 'not whole pixels', 'a calc() that parses to NaN'],
    [{ raw: ' 52.5px', rendered: 52, expected: 52 }, 'not whole pixels', 'a fractional length'],
    [{ raw: '', rendered: 52, expected: 52 }, 'not whole pixels', 'a property that is not declared'],
    [{ raw: '52px', rendered: undefined, expected: 52 }, 'no rendered height', 'a missing nav bar'],
    [{ raw: '52px', rendered: 64, expected: 64 }, 'renders 64px tall', 'a value that stopped following the bar'],
    [{ raw: '52px', rendered: 52, expected: 60 }, 'measures 60px', 'a stale value that drifted from the token tier'],
  ]) {
    const problem = navHeightProblem(probe)
    if (!problem || !problem.includes(fragment)) {
      throw new Error(`Layout check self-test failed: ${description} was judged ${JSON.stringify(problem)}`)
    }
  }
  if (navHeightProblem({ raw: ' 52px', rendered: 52, expected: 52 }) !== null || navHeightProblem({ raw: '68px', rendered: 68.2, expected: 68 }) !== null) {
    throw new Error('Layout check self-test failed: a nav height that equals its bar was reported')
  }
  if (!targetedLines.some((l) => l.includes(`0 of the ${GATE_PAGES.length} gate pages`))) {
    throw new Error('Layout check self-test failed: a page outside the gate list was counted as gate coverage')
  }
  if (gateLines.length === 0 || targetedLines.length === 0) {
    throw new Error('Layout check self-test failed: a run reported nothing about what it skipped')
  }

  await selfTestPool()

  // The teardown verdict: only "ended by itself, non-zero, for the injected reason" passes.
  const stderrWithMarker = `dark 480px /: ${TEARDOWN_PROBE_MARKER}\n`
  if (teardownProblems({ timedOut: false, code: 1, signal: null, stderr: stderrWithMarker }).length !== 0) {
    throw new Error('Layout check self-test failed: a clean teardown was reported as a problem')
  }
  const verdicts = [
    [{ timedOut: true, code: null, signal: 'SIGKILL', stderr: '' }, 'still running', 'a hung probe'],
    [{ timedOut: false, code: 0, signal: null, stderr: stderrWithMarker }, 'exited 0', 'a failure reported green'],
    [{ timedOut: false, code: 1, signal: null, stderr: 'Cannot find module playwright' }, 'injected reason', 'a failure for another reason'],
    [{ timedOut: false, code: null, signal: 'SIGSEGV', stderr: stderrWithMarker }, 'ended by SIGSEGV', 'a crash'],
  ]
  for (const [outcome, fragment, description] of verdicts) {
    expectFailure(
      () => {
        const problems = teardownProblems(outcome)
        if (problems.length) throw new Error(problems.join('; '))
      },
      fragment,
      description,
    )
  }

  console.log('Layout check self-test passed')
}

/** Findings in plan order — page, theme, width, then the fixed passes — whatever finished first. */
const collectFindings = (tasks, results) =>
  tasks.flatMap((task, index) => (results[index]?.findings ?? []).map((message) => `${where(task)}\n    ${message}`))

const summaryLine = (selection, renders, loads, concurrency) => {
  const full = selection.pages.filter((page) => page.depth === FULL_DEPTH).length
  const swept = selection.pages.length - full
  const depths = [
    full ? `${full} at full depth (${describeDepth(FULL_DEPTH)})` : null,
    swept ? `${swept} swept (${describeDepth(SWEEP_DEPTH)})` : null,
  ].filter(Boolean)
  const fixed = [
    selection.withReducedMotion ? 'one prefers-reduced-motion pass' : null,
    selection.withForcedColors ? `${FORCED_COLORS_THEMES.length} forced-colors passes` : null,
    selection.withSearchDialog ? `${SEARCH_DIALOG_THEMES.length} search-dialog passes` : null,
    selection.withFocusRing ? `${FOCUS_RING_THEMES.length * FOCUS_RING_WIDTHS.length} focus-ring passes` : null,
  ].filter(Boolean)
  const listed = fixed.length > 1 ? `${fixed.slice(0, -1).join(', ')} and ${fixed.at(-1)}` : fixed.join('')
  return (
    `Layout check passed: ${renders} render(s) in ${loads} page load(s) over ${selection.pages.length} page(s), ` +
    `${concurrency} at a time — ${depths.join(', ')}; axe at ${[...AXE_WIDTHS].join(' and ')} in every ` +
    `theme rendered${fixed.length ? `, plus ${listed}` : ''}.`
  )
}

async function main() {
  const argv = process.argv.slice(2)
  if (argv.includes(SELF_TEST_FLAG)) {
    await runSelfTest()
    return
  }

  assertGatePagesExist(GATE_PAGES, ALL_PAGE_URLS)
  const selection = parseSelection(argv, GATE_PAGES)
  const concurrency = parseConcurrency(argv)
  const tasks = planTasks(selection)
  const planned = plannedRenders(selection)
  if (tasks.length !== planned) {
    throw new Error(`the plan holds ${tasks.length} render(s) but the matrix calls for ${planned}; refusing to run`)
  }

  if (!existsSync(DIST)) {
    console.error(`No build output at ${DIST}. Run the build first.`)
    process.exitCode = 1
    return
  }

  // A targeted page that is not in dist would answer 404 and still be reported
  // as rendered. Catch it before the browser starts.
  const notBuilt = selection.pages.filter(({ url }) => !resolveFile(DIST, url))
  if (notBuilt.length) {
    console.error(`Not in dist: ${notBuilt.map((p) => p.url).join(', ')}`)
    console.error('Run the build first — a URL that 404s would otherwise pass every check.')
    process.exitCode = 1
    return
  }

  // Before trusting the run to end, prove that it ends: a failure injected mid-run, in a child
  // process, has to tear down its browser and server and exit non-zero by itself.
  const teardown = await proveTeardown()
  if (teardown.length) {
    console.error('Layout check FAILED before measuring anything: the teardown probe')
    for (const problem of teardown) console.error(`  ${problem}`)
    process.exitCode = 1
    return
  }
  console.log(
    `layout: teardown probe passed — a failure injected mid-run closed Chromium and the server and ` +
      `exited non-zero within ${TEARDOWN_DEADLINE_MS / 1000} s`,
  )

  /*
    Printed rather than inferred, for the same reason the card renderer prints it: everything
    below is a measurement — geometry at six widths, and a count of distinct painted colours that
    decides whether a label is legible — and glyph rasterisation differs between Chromium builds.
    This line is how the next person tells "I ran a different browser" from "the layout moved".
  */
  const { results, completed, loads } = await runLayoutGate({
    tasks,
    concurrency,
    onLaunch: (chosen) =>
      console.log(`layout: measuring with ${chosen.executablePath ?? "Playwright's own pinned Chromium"}`),
  })

  const failures = collectFindings(tasks, results)
  // Counted from what completed, not from what started: a task that returned before its
  // render, or a pass that silently stopped running, shows up here.
  if (completed !== planned) {
    failures.push(`run accounting\n    completed ${completed} render(s) but planned ${planned}`)
  }

  if (failures.length) {
    console.error('Layout check FAILED:\n')
    for (const f of failures) console.error(`  ${f}\n`)
    console.error(`${failures.length} problem(s) across ${completed} render(s).`)
    process.exitCode = 1
    return
  }

  console.log(summaryLine(selection, completed, loads, concurrency))
  console.log('  no sideways scroll, no small touch targets, no axe violations, no console errors, every heading permalink named by its heading\'s text, every spoken label in its page\'s language, the header and footer naming the product\'s places as the site does.')
  if (selection.withForcedColors) {
    const measured = tasks
      .map((task, index) => ({ task, samples: results[index]?.samples }))
      .filter(({ task, samples }) => task.kind === 'forced-colors' && samples)
      .map(({ task, samples }) => `${task.theme}: ${samples.map((s) => `${s.what} ${s.colours}`).join(', ')}`)
    const glyphCount = tasks
      .map((task, index) => (task.kind === 'forced-colors' ? results[index]?.glyphs : null))
      .find((n) => typeof n === 'number') ?? 0
    console.log(
      `  forced-colors: ${FORCED_COLORS_TARGETS.length} label(s) measured as pixels in ` +
        `${FORCED_COLORS_THEMES.join(' and ')}, none lost to the backplate (distinct colours — ${measured.join('; ')}); ` +
        `${glyphCount} active masked glyph(s) read in each, every one visible and in its own system ink.`,
    )
  }
  if (selection.withSearchDialog) {
    const measured = tasks
      .map((task, index) => ({ task, dialog: results[index]?.dialog }))
      .filter(({ task, dialog }) => task.kind === 'search-dialog' && dialog)
      .map(({ task, dialog }) =>
        `${task.theme}: ${dialog.texts} text node(s), ${dialog.excerptTexts} in unselected excerpts, ` +
          `lowest ${dialog.lowest.ratio.toFixed(2)}:1 (${dialog.lowest.label})`)
    console.log(
      `  search dialog: open on "${SEARCH_DIALOG_QUERY}" in ${SEARCH_DIALOG_THEMES.join(' and ')}, every text and ` +
        `both boundaries measured composited — ${measured.join('; ')}.`,
    )
  }
  if (selection.withFocusRing) {
    const rings = tasks
      .map((task, index) => ({ task, rings: results[index]?.rings }))
      .filter(({ task, rings }) => task.kind === 'focus-ring' && rings)
    const controls = rings.reduce((sum, { rings }) => sum + rings.measured, 0)
    const lowest = rings
      .map(({ task, rings }) => ({ task, ...rings.lowest }))
      .filter(({ ratio }) => ratio !== undefined)
      .sort((a, b) => a.ratio - b.ratio)[0]
    console.log(
      `  focus ring: Tab through the header in ${FOCUS_RING_THEMES.join(' and ')} at ` +
        `${FOCUS_RING_WIDTHS.join('/')}, ${controls} focus stop(s), every one the theme's ring and none off ` +
        `the viewport — lowest ${lowest ? `${lowest.ratio.toFixed(2)}:1 (${lowest.what}, ${lowest.task.theme} ${lowest.task.width}px)` : 'not measured'}.`,
    )
  }
  for (const line of notCoveredLines(selection, { gatePages: GATE_PAGES, allPageUrls: ALL_PAGE_URLS })) {
    console.log(`  ${line}`)
  }
}

/*
  Only when run as a script. This module exports `READABLE_LABEL_COLOUR_FLOOR`, `parseSelection` and
  the runner the teardown probe drives, so it is meant to be imported — and an unguarded `main()`
  meant that importing any of them started a server and a browser and ran the whole gate as a side
  effect. Same guard as `shoot-og-image.mjs`, where a bare import would have overwritten a committed
  file.
*/
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(reportFatal)
}
