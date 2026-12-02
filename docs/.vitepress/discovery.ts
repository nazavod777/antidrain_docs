/**
 * What search engines and language models read about a page that a person never sees: the hreflang
 * alternates, the structured data, the per-page Markdown mirrors and the `llms.txt` pair.
 *
 * Pure on purpose, like pages.ts: **no VitePress, Vite or Node imports**, so config.ts can build the
 * head and the sitemap from it and check-urls.mjs can import it under `--experimental-strip-types`
 * and prove every rule here in its `--self-test`, without a build. Reading the sources and writing
 * `dist/` belong to config.ts; everything in here is a function of strings.
 *
 * Two facts it keeps in one place so they cannot drift apart:
 *
 * - The URL a page is served at, and so the URL its canonical, its hreflang alternates and its
 *   sitemap entry all name. VitePress emits directory URLs (`/en/faq/`), and a hreflang that points
 *   at a redirecting twin (`/en/faq`) is one a crawler may discard, so every alternate here is the
 *   canonical form, trailing slash included.
 * - The `@id`s of the product's JSON-LD nodes. They are copied byte for byte from antidrain_site
 *   (`scripts/discovery/jsonLd.mjs`), because a graph that names `#organization` links to the
 *   product's node only if the string is identical.
 */
import { GROUPS, LABELS, LOCALES, PAGE_SLUGS, pageUrl, sourceFile, type Locale } from './pages.ts'

/** The docs host, as every canonical URL on it is written. */
export const DOCS_ORIGIN = 'https://docs.antidrain.me'

/** The product's canonical host. Its `@id`s below hang off it. */
export const APP_ORIGIN = 'https://www.antidrain.me'

/** The product's JSON-LD node ids. Identical to the site's, or the graphs do not connect. */
export const ORGANIZATION_ID = `${APP_ORIGIN}/#organization`
export const APP_ID = `${APP_ORIGIN}/#app`

/** This site's own WebSite node. */
export const WEBSITE_ID = `${DOCS_ORIGIN}/#website`

export const SITE_NAME = 'AntiDrain Docs'
export const LLMS_FILE = 'llms.txt'
export const LLMS_FULL_FILE = 'llms-full.txt'

/** The order the two languages are written in: English first, as the root locale and x-default are. */
export const LLMS_LOCALE_ORDER: readonly Locale[] = ['en', 'ru']

const LANGUAGE_NAME: Record<Locale, string> = { en: 'English', ru: 'Русский' }

export type HreflangAlternates = { en: string; ru: string; 'x-default': string }

/** A page as the discovery layer names it: its language, its slug (`''` is the locale index) and nothing else. */
export interface PageRef {
  lang: Locale
  slug: string
}

/** The canonical URL of a page, with VitePress's directory form. */
export const canonicalUrl = (lang: Locale, slug: string): string => `${DOCS_ORIGIN}${pageUrl(lang, slug)}`

/** The Markdown mirror's path inside `dist/`, and so under the docs host. */
export const mirrorPath = (lang: Locale, slug: string): string => `${lang}/${slug === '' ? 'index' : slug}.md`

export const mirrorUrl = (lang: Locale, slug: string): string => `${DOCS_ORIGIN}/${mirrorPath(lang, slug)}`

/**
 * What a source path names: the root language picker, a localised page, or neither.
 *
 * Accepts the path as authored (`en/faq.md`) and as VitePress rewrites it (`en/faq/index.md`, which
 * is what `pageData.relativePath` holds at render time and what the sitemap derives its URLs from),
 * so the head and the sitemap can both call in with whichever they have.
 */
export const classifySource = (relativePath: string): { kind: 'root' } | ({ kind: 'page' } & PageRef) | null => {
  const path = relativePath.replace(/^\/+/, '')
  if (path === 'index.md') return { kind: 'root' }
  const match = /^(ru|en)\/(?:([a-z0-9-]+)(?:\/index)?)\.md$/.exec(path)
  if (!match) return null
  const [, lang, name] = match
  const slug = name === 'index' ? '' : name
  if (!PAGE_SLUGS.includes(slug)) return null
  return { kind: 'page', lang: lang as Locale, slug }
}

/**
 * The hreflang alternates of a page, or `null` for a path that is not a page (the 404, a stray file).
 *
 * The locale indexes and the root picker share one set — the two language homes plus the picker as
 * `x-default`, because the picker is what a reader in neither language is shown. A content page
 * names its own twin in each language, and English as the `x-default`: the root locale is English
 * and the picker has no counterpart to this page. Used by `transformPageData` for the `<link>`s and
 * by `sitemap.transformItems` for the `<xhtml:link>`s, which is the point — the sitemap used to
 * derive its own, from the locale folders, and gave the English locale index two `hreflang="en"`.
 */
export const alternatesFor = (relativePath: string): HreflangAlternates | null => {
  const source = classifySource(relativePath)
  if (!source) return null
  if (source.kind === 'root' || source.slug === '') {
    return { en: canonicalUrl('en', ''), ru: canonicalUrl('ru', ''), 'x-default': `${DOCS_ORIGIN}/` }
  }
  return {
    en: canonicalUrl('en', source.slug),
    ru: canonicalUrl('ru', source.slug),
    'x-default': canonicalUrl('en', source.slug),
  }
}

const JSON_LD_ESCAPES: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
}

/**
 * JSON-LD text that is safe inside a `<script>` element: minified, raw UTF-8 (Cyrillic stays
 * Cyrillic), with the five characters that can end the element, open a comment or break a
 * JavaScript line written as JSON escapes. Every JSON parser reads them back as the same character,
 * so a heading containing `</script>` stays data.
 */
export const serializeJsonLd = (graph: object): string => {
  if (typeof graph !== 'object' || graph === null || Array.isArray(graph)) {
    throw new Error('JSON-LD must be a plain object')
  }
  return JSON.stringify(graph).replace(/[<>&\u2028\u2029]/g, (character) => JSON_LD_ESCAPES[character])
}

// ---------------------------------------------------------------------------------------------
// Markdown reading
// ---------------------------------------------------------------------------------------------

const HEADING_ATTRIBUTE = /\s*\{#[^}]*\}\s*$/
const QUOTE_PREFIX = /^((?:\s{0,3}>\s?)*)/
const CONTAINER_OPENING = /^:{3,}\s*([A-Za-z][\w-]*)\b\s*(.*)$/
const CONTAINER_CLOSING = /^:{3,}\s*$/

interface FenceState {
  marker: string
  depth: number
}

const quoteDepth = (prefix: string): number => (prefix.match(/>/g) ?? []).length

/** Strips exactly `depth` leading blockquote markers (`>`), returning `null` if the line exits that quote level. */
const stripQuoteDepth = (line: string, depth: number): string | null => {
  let rest = line
  for (let i = 0; i < depth; i++) {
    const match = /^\s{0,3}>\s?/.exec(rest)
    if (!match) return null
    rest = rest.slice(match[0].length)
  }
  return rest
}

/** Opening fence at its blockquote depth (CommonMark forbids backticks in a backtick info string). */
const openFence = (line: string): FenceState | null => {
  const prefix = QUOTE_PREFIX.exec(line)?.[1] ?? ''
  const rest = line.slice(prefix.length)
  const match = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(rest)
  if (!match) return null
  const [, marker, info] = match
  if (marker[0] === '`' && info.includes('`')) return null
  return { marker, depth: quoteDepth(prefix) }
}

/**
 * Classifies a line while a code fence is open: `'exited'` when the enclosing blockquote ends
 * (closing the fence before this line), `'closing'` on a valid closing fence at the same quote
 * depth, or `'inside'` otherwise.
 */
const checkFenceLine = (line: string, fence: FenceState): 'inside' | 'closing' | 'exited' => {
  const inner = stripQuoteDepth(line, fence.depth)
  if (inner === null) return 'exited'
  const close = /^\s{0,3}(`{3,}|~{3,})[ \t]*$/.exec(inner)
  if (close && close[1][0] === fence.marker[0] && close[1].length >= fence.marker.length) {
    return 'closing'
  }
  return 'inside'
}

/** The markdown without its `---` frontmatter block. */
export const stripFrontmatter = (markdown: string): string => markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')

const FRONTMATTER_BLOCK = /^---\r?\n([\s\S]*?)\r?\n---/

/** A plain YAML scalar cannot begin with these: they open a block, flow, anchor, tag, alias, comment or directive. */
const YAML_INDICATOR_START = /^(?:[>|[\]{}&*!%@`#]|[-?]\s)/

/** Plain YAML scalars that js-yaml (gray-matter / VitePress) reads as null, boolean, number (incl. sexagesimal) or timestamp rather than a string. */
const YAML_NON_STRING_SCALAR =
  /^(?:null|~|true|false|yes|no|on|off|[-+]?(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:e[-+]?\d+)?|[-+]?0x[0-9a-f_]+|[-+]?0o[0-7_]+|[-+]?0b[01_]+|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+(?:\.[0-9_]*)?|[-+]?\.(?:inf|nan)|\d{4}-\d{1,2}-\d{1,2}(?:(?:[tT]|[ \t]+)\d{1,2}:\d{2}:\d{2}(?:\.\d*)?(?:[ \t]*(?:Z|[-+]\d{1,2}(?::\d{2})?))?)?)$/i

const unsupportedYaml = (key: string, line: string, reason: string): Error =>
  new Error(
    `discovery: the frontmatter field "${key}" (${JSON.stringify(line)}) is ${reason}. Only a one-line plain, 'single-quoted' ` +
      `or "double-quoted" scalar is read here, and VitePress would read anything else differently — write the value on one line.`,
  )

/** What may follow a closing quote: nothing, or a YAML comment. */
const assertOnlyComment = (key: string, line: string, rest: string): void => {
  if (rest.trim() !== '' && !/^\s+#/.test(rest)) throw unsupportedYaml(key, line, 'followed by text after its closing quote')
}

/** A "double-quoted" scalar. `\"` and `\\` are the only escapes read; the many others YAML has are rejected, not guessed. */
const readDoubleQuoted = (key: string, line: string, value: string): string => {
  let text = ''
  for (let index = 1; index < value.length; index++) {
    const character = value[index]
    if (character === '\\') {
      const escaped = value[index + 1]
      if (escaped !== '"' && escaped !== '\\') throw unsupportedYaml(key, line, `using the escape \\${escaped ?? ''}`)
      text += escaped
      index++
    } else if (character === '"') {
      assertOnlyComment(key, line, value.slice(index + 1))
      return text
    } else {
      text += character
    }
  }
  throw unsupportedYaml(key, line, 'a quoted scalar that does not close on its line')
}

/** A 'single-quoted' scalar, where `''` is the only escape. */
const readSingleQuoted = (key: string, line: string, value: string): string => {
  let text = ''
  for (let index = 1; index < value.length; index++) {
    const character = value[index]
    if (character === "'" && value[index + 1] === "'") {
      text += "'"
      index++
    } else if (character === "'") {
      assertOnlyComment(key, line, value.slice(index + 1))
      return text
    } else {
      text += character
    }
  }
  throw unsupportedYaml(key, line, 'a quoted scalar that does not close on its line')
}

/**
 * One scalar from the frontmatter block. These pages carry `title` and `description` and nothing else.
 *
 * VitePress reads the block with gray-matter (js-yaml), which this pure module cannot import, so it
 * reads the subset both parsers agree on and **throws on everything else** instead of guessing: a
 * folded or literal block (`>-`, `|`), a flow collection, an anchor, a tag, an empty value, a value
 * continued on an indented line, or a quoted scalar using an escape this reader does not know. The
 * alternative was a title of the literal text `>-` in `llms.txt` while the page itself said
 * something else.
 */
export const frontmatterField = (markdown: string, key: string): string | undefined => {
  const block = FRONTMATTER_BLOCK.exec(markdown)?.[1]
  if (block === undefined) return undefined
  const lines = block.split(/\r?\n/)
  const at = lines.findIndex((candidate) => candidate.startsWith(`${key}:`))
  if (at === -1) return undefined
  const line = lines[at]
  const value = line.slice(key.length + 1).trim()
  if (value === '') throw unsupportedYaml(key, line, 'empty, or a block that starts on the next line')
  if (YAML_INDICATOR_START.test(value)) throw unsupportedYaml(key, line, `a ${value[0]} scalar, which is not a plain one-line value`)
  for (const following of lines.slice(at + 1)) {
    if (following.trim() === '') continue
    if (/^\s/.test(following)) throw unsupportedYaml(key, line, `continued on the indented line ${JSON.stringify(following)}`)
    break
  }
  if (value.startsWith('"')) return readDoubleQuoted(key, line, value)
  if (value.startsWith("'")) return readSingleQuoted(key, line, value)
  const plain = value.replace(/\s+#.*$/, '')
  if (plain === '') throw unsupportedYaml(key, line, 'empty after stripping its comment')
  if (YAML_NON_STRING_SCALAR.test(plain)) {
    throw unsupportedYaml(key, line, `an unquoted YAML non-string scalar (${JSON.stringify(plain)}) — quote it if you want a string`)
  }
  if (/:(?:\s|$)/.test(plain)) throw unsupportedYaml(key, line, 'a plain scalar containing ": ", which YAML reads as a mapping')
  return plain
}

/** Inline markdown reduced to the words a reader sees. */
const inlineText = (text: string): string =>
  text
    .replace(HEADING_ATTRIBUTE, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>\n]+>/g, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=$|[\s).,;:!?])/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * A block of markdown as plain text: no markup, no containers, no tables' pipes — paragraphs and
 * list items on their own lines. What a FAQ answer carries in structured data, where markup would be
 * read as literal characters.
 */
const plainText = (lines: readonly string[]): string => {
  const blocks: string[] = []
  let paragraph: string[] = []
  let fence: FenceState | null = null
  const flush = () => {
    if (paragraph.length) blocks.push(inlineText(paragraph.join(' ')))
    paragraph = []
  }
  for (const line of lines) {
    if (fence !== null) {
      const state = checkFenceLine(line, fence)
      if (state === 'closing') {
        fence = null
        continue
      }
      if (state === 'inside') {
        blocks.push(line.trim())
        continue
      }
      fence = null
    }
    const opened = openFence(line)
    if (opened !== null) {
      flush()
      fence = opened
      continue
    }
    if (CONTAINER_CLOSING.test(line)) {
      flush()
      continue
    }
    const container = CONTAINER_OPENING.exec(line)
    if (container) {
      flush()
      const title = inlineText(container[2])
      if (title) blocks.push(/[.!?:]$/.test(title) ? title : `${title}.`)
      continue
    }
    if (line.trim() === '' || /^\|?\s*:?-{3,}/.test(line.trim())) {
      flush()
      continue
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      blocks.push(inlineText(heading[1]))
      continue
    }
    const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(line)
    if (item) {
      flush()
      blocks.push(inlineText(item[1]))
      continue
    }
    if (line.trim().startsWith('|')) {
      flush()
      blocks.push(
        line
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((cell) => inlineText(cell))
          .join(' · '),
      )
      continue
    }
    paragraph.push(line.trim())
  }
  flush()
  return blocks.filter(Boolean).join('\n')
}

export interface FaqItem {
  question: string
  answer: string
}

/**
 * The question-and-answer pairs on an FAQ page: every `##` heading that ends in a question mark,
 * with the text under it up to the next `##`. The closing "Next" / «Дальше» section is a list of
 * links and not a question, so it ends the last answer and is never one itself. A `##` inside a code
 * fence is code, not a heading.
 */
export const extractFaqItems = (markdown: string): FaqItem[] => {
  const items: FaqItem[] = []
  let current: { question: string; lines: string[] } | null = null
  let fence: FenceState | null = null
  const close = () => {
    if (current) items.push({ question: current.question, answer: plainText(current.lines) })
    current = null
  }
  for (const line of stripFrontmatter(markdown).split(/\r?\n/)) {
    if (fence !== null) {
      const state = checkFenceLine(line, fence)
      if (state === 'closing') {
        fence = null
        current?.lines.push(line)
        continue
      }
      if (state === 'inside') {
        current?.lines.push(line)
        continue
      }
      fence = null
    }
    const opened = openFence(line)
    if (opened !== null) {
      fence = opened
      current?.lines.push(line)
      continue
    }
    const heading = /^##\s+(.*)$/.exec(line)
    if (heading) {
      close()
      const question = inlineText(heading[1])
      if (question.endsWith('?')) current = { question, lines: [] }
      continue
    }
    current?.lines.push(line)
  }
  close()
  return items.filter((item) => item.answer !== '')
}

// ---------------------------------------------------------------------------------------------
// Structured data
// ---------------------------------------------------------------------------------------------

const SCHEMA_CONTEXT = 'https://schema.org'

const ref = (id: string) => ({ '@id': id })

const websiteNode = () => ({
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  name: SITE_NAME,
  url: `${DOCS_ORIGIN}/`,
  inLanguage: [...LLMS_LOCALE_ORDER],
  publisher: ref(ORGANIZATION_ID),
})

export interface JsonLdPage {
  /** The source path, authored (`en/faq.md`) or rewritten (`en/faq/index.md`). */
  relativePath: string
  title: string
  description?: string
  /** Last commit time, milliseconds since the epoch, as VitePress's `lastUpdated`. */
  lastUpdated?: number
  /** The page's markdown source — read only for the FAQ. */
  markdown?: string
}

/**
 * The page's structured data as one `@graph`, or `null` where it has none.
 *
 * - The root picker: the `WebSite`.
 * - A locale index: the `WebSite` and the overview as a `TechArticle`. No breadcrumb — the index is
 *   the top of the trail, and a trail of one item is not one.
 * - Every other page: a `TechArticle` and a `BreadcrumbList` (docs home, then the page), both tied to
 *   the site's `WebSite` and to the product's `#organization` and `#app` by `@id`.
 * - `faq.md`, and only it: a `FAQPage` built from its questions.
 * - The 404, a stray file, anything that is not a page: nothing.
 */
export const jsonLdForPage = ({ relativePath, title, description, lastUpdated, markdown }: JsonLdPage): object | null => {
  const source = classifySource(relativePath)
  if (!source) return null
  if (source.kind === 'root') return { '@context': SCHEMA_CONTEXT, '@graph': [websiteNode()] }

  const { lang, slug } = source
  const url = canonicalUrl(lang, slug)
  const article: Record<string, unknown> = {
    '@type': 'TechArticle',
    '@id': `${url}#article`,
    headline: title,
    ...(description ? { description } : {}),
    inLanguage: lang,
    url,
    ...(typeof lastUpdated === 'number' && Number.isFinite(lastUpdated) ? { dateModified: new Date(lastUpdated).toISOString() } : {}),
    isPartOf: ref(WEBSITE_ID),
    publisher: ref(ORGANIZATION_ID),
    about: ref(APP_ID),
  }

  if (slug === '') return { '@context': SCHEMA_CONTEXT, '@graph': [websiteNode(), article] }

  const graph: object[] = [
    article,
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: SITE_NAME, item: canonicalUrl(lang, '') },
        { '@type': 'ListItem', position: 2, name: title, item: url },
      ],
    },
  ]
  if (slug === 'faq') {
    const items = extractFaqItems(markdown ?? '')
    if (items.length === 0) throw new Error(`discovery: ${relativePath} has no question to build its FAQPage from`)
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      url,
      inLanguage: lang,
      isPartOf: ref(WEBSITE_ID),
      mainEntity: items.map(({ question, answer }) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: answer },
      })),
    })
  }
  return { '@context': SCHEMA_CONTEXT, '@graph': graph }
}

// ---------------------------------------------------------------------------------------------
// Markdown mirrors and llms.txt
// ---------------------------------------------------------------------------------------------

/**
 * Where a link written in a page's markdown goes, as an absolute URL on the docs host. A page link
 * (`/en/glossary`) takes the canonical directory form so it names the URL the site serves rather
 * than one that redirects; a same-page `#fragment` is anchored to its page, because in a file that
 * is concatenated with thirty others a bare fragment points nowhere. Other schemes pass through.
 */
const absoluteLink = (target: string, pageUrlAbsolute: string): string => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return target
  let resolved: URL
  try {
    resolved = new URL(target, pageUrlAbsolute)
  } catch {
    return target
  }
  const page = /^\/(ru|en)\/([a-z0-9-]+)\/?$/.exec(resolved.pathname)
  if (resolved.origin === DOCS_ORIGIN && page && PAGE_SLUGS.includes(page[2])) {
    resolved.pathname = pageUrl(page[1] as Locale, page[2])
  }
  return resolved.href
}

/** Unescapes CommonMark ASCII-punctuation backslash escapes in a link destination. */
const unescapeLinkDestination = (value: string): string =>
  value.replace(/\\([!"#$%&'()*+,-./:;<=>?@[\\\]^_`{|}~])/g, '$1')

/** Escapes literal backslashes before ASCII punctuation (and `<`/`>` inside angle brackets) so a URL round-trips through CommonMark unchanged. */
const escapeLinkDestination = (value: string, angleBracketed: boolean): string => {
  const escapedSlashes = value.replace(/\\(?=[!"#$%&'()*+,-./:;<=>?@[\\\]^_`{|}~])/g, '\\\\')
  return angleBracketed ? escapedSlashes.replace(/[<>]/g, '\\$&') : escapedSlashes
}

/** CommonMark link destination validity: angle-bracketed destinations allow escaped `\<`/`\>`; bare ones require balanced unescaped parens. */
const isValidLinkDestination = (rawTarget: string): boolean => {
  if (rawTarget.startsWith('<')) {
    return /^<(?:\\.|[^<>\r\n\\])*>$/.test(rawTarget)
  }
  let depth = 0
  for (let i = 0; i < rawTarget.length; i++) {
    const ch = rawTarget[i]
    if (ch === '\\' && i + 1 < rawTarget.length) {
      i++
      continue
    }
    if (ch === '(') depth++
    else if (ch === ')') {
      if (depth === 0) return false
      depth--
    }
  }
  return depth === 0
}

const formatLinkTarget = (rawTarget: string, pageUrlAbsolute: string): string => {
  const unwrapped = rawTarget.startsWith('<') ? rawTarget.slice(1, -1) : rawTarget
  const resolved = absoluteLink(unescapeLinkDestination(unwrapped), pageUrlAbsolute)
  const escapedBare = escapeLinkDestination(resolved, false)
  const needsAngles = rawTarget.startsWith('<') || /[\s<>]/.test(resolved) || !isValidLinkDestination(escapedBare)
  return needsAngles ? `<${escapeLinkDestination(resolved, true)}>` : escapedBare
}

/**
 * Reads a CommonMark inline link's `(dest "optional title")` starting at `openParen` (the `(` right
 * after `]`), honoring angle-bracketed destinations, backslash escapes (`\)`, `\>`) and balanced
 * nested parentheses. Returns `{ rawTarget, titlePart, closeParen }` or `null`.
 */
const readInlineLinkGroup = (text: string, openParen: number): { rawTarget: string; titlePart: string; closeParen: number } | null => {
  let pos = openParen + 1
  while (pos < text.length && /[ \t]/.test(text[pos])) pos++
  if (pos >= text.length) return null
  const targetStart = pos
  if (text[pos] === '<') {
    pos++
    while (pos < text.length) {
      if (text[pos] === '\\' && pos + 1 < text.length) {
        pos += 2
        continue
      }
      if (text[pos] === '<' || text[pos] === '\n' || text[pos] === '\r') return null
      if (text[pos] === '>') {
        pos++
        break
      }
      pos++
    }
    if (text[pos - 1] !== '>') return null
  } else {
    let depth = 0
    while (pos < text.length) {
      const ch = text[pos]
      if (ch === '\\' && pos + 1 < text.length) {
        pos += 2
        continue
      }
      if (/[ \t\r\n]/.test(ch)) break
      if (ch === '(') {
        depth++
      } else if (ch === ')') {
        if (depth === 0) break
        depth--
      }
      pos++
    }
    if (depth !== 0 || pos === targetStart) return null
  }
  const rawTarget = text.slice(targetStart, pos)
  const titleStart = pos
  while (pos < text.length && /[ \t]/.test(text[pos])) pos++
  if (pos < text.length && text[pos] !== ')') {
    const opener = text[pos]
    const closer = opener === '"' ? '"' : opener === "'" ? "'" : opener === '(' ? ')' : null
    if (!closer || pos === titleStart) return null
    pos++
    while (pos < text.length && text[pos] !== closer) {
      if (text[pos] === '\\' && pos + 1 < text.length) pos += 2
      else pos++
    }
    if (pos >= text.length) return null
    pos++
    while (pos < text.length && /[ \t]/.test(text[pos])) pos++
  }
  if (text[pos] !== ')') return null
  return { rawTarget, titlePart: text.slice(titleStart, pos).trimEnd(), closeParen: pos }
}

const absolutiseSegment = (segment: string, pageUrlAbsolute: string): string => {
  let out = ''
  let i = 0
  while (i < segment.length) {
    const at = segment.indexOf('](', i)
    if (at === -1) {
      out += segment.slice(i)
      break
    }
    const parsed = readInlineLinkGroup(segment, at + 1)
    if (!parsed || !isValidLinkDestination(parsed.rawTarget)) {
      out += segment.slice(i, at + 2)
      i = at + 2
      continue
    }
    out += `${segment.slice(i, at)}](${formatLinkTarget(parsed.rawTarget, pageUrlAbsolute)}${parsed.titlePart})`
    i = parsed.closeParen + 1
  }
  return out
}

/** Absolutises every markdown link and image target in a line, leaving inline code alone. */
const absolutiseLine = (line: string, pageUrlAbsolute: string): string =>
  line
    .split(/(`+[^`]*`+)/)
    .map((part, index) => (index % 2 === 1 ? part : absolutiseSegment(part, pageUrlAbsolute)))
    .join('')

const LINK_LABEL = String.raw`\[(?:\\.|[^\\[\]])+\]`
const LINK_DEST_TOKEN = String.raw`(?:<(?:\\.|[^<>\r\n\\])*>|[^\s<>]+)`
const OPTIONAL_TITLE_END = String.raw`(?:[ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?[ \t]*$`
/** A reference-style link definition (`[label]: /en/glossary "Title"` or inside blockquotes, including escaped `\]` in labels and `\>` in angle-bracketed destinations). */
const LINK_DEFINITION_INLINE = new RegExp(`^((?:\\s{0,3}>\\s?)*\\s{0,3}${LINK_LABEL}:[ \\t]*)(${LINK_DEST_TOKEN})(${OPTIONAL_TITLE_END})`)
/** A reference-style link definition whose destination sits on the following line (`[label]:\n  /en/glossary`). */
const LINK_DEFINITION_OPEN = new RegExp(`^((?:\\s{0,3}>\\s?)*)\\s{0,3}${LINK_LABEL}:[ \\t]*$`)
const LINK_DEFINITION_NEXT = new RegExp(`^(\\s*)(${LINK_DEST_TOKEN})(${OPTIONAL_TITLE_END})`)
/** Block-level openers that interrupt an unfinished reference definition instead of serving as its destination. */
const BLOCK_INTERRUPT = /^\s{0,3}(?:#{1,6}(?:\s|$)|(?:[-*_][ \t]*){3,}$|(?:[-*+]|\d+[.)])[ \t]+)/

/**
 * The line with its reference-style definition's target made absolute, or `undefined` when the line
 * is not a single-line definition. Supports top-level and blockquoted definitions; fenced code
 * never gets here.
 */
const absolutiseDefinition = (line: string, pageUrlAbsolute: string): string | undefined => {
  const match = LINK_DEFINITION_INLINE.exec(line)
  if (!match) return undefined
  const [, label, target, rest] = match
  if (!isValidLinkDestination(target)) return undefined
  return `${label}${formatLinkTarget(target, pageUrlAbsolute)}${rest}`
}

export interface MirrorOptions {
  title: string
  canonicalUrl: string
  lang: Locale
}

/**
 * A page as clean Markdown for a reader that is not a browser. No frontmatter, no heading
 * attributes, no VitePress containers (a `::: warning Title` block becomes a blockquote that leads
 * with its title in bold), and every link absolute. The page's own first heading is replaced by a
 * header that also names the canonical URL and the language, so a mirror read on its own — or as one
 * of thirty in `llms-full.txt` — says where it came from.
 */
export const markdownMirror = (markdown: string, { title, canonicalUrl: sourceUrl, lang }: MirrorOptions): string => {
  const body: string[] = []
  let fence: FenceState | null = null
  let inContainer = false
  let pendingDefinitionDepth: number | null = null
  const emit = (line: string) => body.push(inContainer ? (line === '' ? '>' : `> ${line}`) : line)

  for (const line of stripFrontmatter(markdown).split(/\r?\n/)) {
    if (fence !== null) {
      const state = checkFenceLine(line, fence)
      if (state === 'closing') {
        fence = null
        emit(line)
        continue
      }
      if (state === 'inside') {
        emit(line)
        continue
      }
      fence = null
    }
    const opened = openFence(line)
    if (opened !== null) {
      pendingDefinitionDepth = null
      fence = opened
      emit(line)
      continue
    }
    if (CONTAINER_CLOSING.test(line)) {
      pendingDefinitionDepth = null
      inContainer = false
      continue
    }
    const container = CONTAINER_OPENING.exec(line)
    if (container) {
      pendingDefinitionDepth = null
      inContainer = true
      const containerTitle = container[2].trim()
      if (containerTitle) {
        emit(`**${containerTitle}**`)
        emit('')
      }
      continue
    }
    if (pendingDefinitionDepth !== null) {
      const expectedDepth = pendingDefinitionDepth
      pendingDefinitionDepth = null
      const quotePrefix = QUOTE_PREFIX.exec(line)?.[1] ?? ''
      const afterQuote = line.slice(quotePrefix.length)
      if (
        afterQuote.trim() !== '' &&
        quoteDepth(quotePrefix) === expectedDepth &&
        !BLOCK_INTERRUPT.test(afterQuote) &&
        !LINK_DEFINITION_INLINE.test(line) &&
        !LINK_DEFINITION_OPEN.test(line)
      ) {
        const nextMatch = LINK_DEFINITION_NEXT.exec(afterQuote)
        if (nextMatch && isValidLinkDestination(nextMatch[2])) {
          const [, lead, target, rest] = nextMatch
          emit(`${quotePrefix}${lead}${formatLinkTarget(target, sourceUrl)}${rest}`)
          continue
        }
      }
    }
    const inlineDefinition = absolutiseDefinition(line, sourceUrl)
    if (inlineDefinition !== undefined) {
      emit(inlineDefinition)
      continue
    }
    const openedDefinition = LINK_DEFINITION_OPEN.exec(line)
    if (openedDefinition) {
      pendingDefinitionDepth = quoteDepth(openedDefinition[1])
      emit(line)
      continue
    }
    emit(absolutiseLine(line.replace(/^(#{1,6}\s+.*?)\s*\{#[^}]*\}\s*$/, '$1'), sourceUrl))
  }

  // The page's own H1 is the header the mirror writes; keep it only if it says something else.
  const firstContent = body.findIndex((line) => line.trim() !== '')
  if (firstContent !== -1 && body[firstContent] === `# ${title}`) body.splice(firstContent, 1)

  // A container's title is followed by a blank quote line and its source usually has one too, and the
  // last line of a container is blank: keep one blank quote line between blocks and none at the edges.
  const tidy = body.filter((line, index) => line !== '>' || (body[index - 1] !== '>' && body[index + 1]?.startsWith('>')))
  const text = tidy.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return `# ${title}\n\nSource: ${sourceUrl}\nLanguage: ${lang}\n\n${text}\n`
}

/** One page's entry in the generated indexes. */
export interface DiscoveryPage extends PageRef {
  title: string
  description: string
}

const PRODUCT_LINE =
  `AntiDrain is a browser-based EVM wallet rescue workspace at ${APP_ORIGIN}/, in English and Russian. ` +
  `These pages are its documentation.`

/** The sidebar's groups in reading order. Read here, not passed in, so a caller cannot order pages itself. */
const GROUP_ORDER = GROUPS.map(({ key, pages }) => ({ key, slugs: [...pages] as string[] }))

/** The sections of `llms.txt`, one per language and sidebar group, in reading order. */
const llmsSections = (pages: readonly DiscoveryPage[]): string[] =>
  LLMS_LOCALE_ORDER.flatMap((lang) =>
    GROUP_ORDER.flatMap(({ key, slugs }) => {
      const entries = slugs
        .map((slug) => pages.find((page) => page.lang === lang && page.slug === slug))
        .filter((page): page is DiscoveryPage => page !== undefined)
      if (entries.length === 0) return []
      const heading = `## ${LANGUAGE_NAME[lang]} — ${(LABELS[lang].groups as Record<string, string>)[key]}`
      const lines = entries.map((page) => `- [${page.title}](${mirrorUrl(lang, page.slug)})${page.description ? `: ${page.description}` : ''}`)
      return [`${heading}\n${lines.join('\n')}`]
    }),
  )

/**
 * `/llms.txt`: the index a language model reads first. The llms.txt convention — a title, a one-line
 * summary, then link lists — with each page linked at its Markdown mirror, which is the form such a
 * reader wants. Both languages, grouped as the sidebar groups them; the product and its own index are
 * linked last, under "Optional", where the convention puts what can be skipped.
 */
export const renderLlmsTxt = (pages: readonly DiscoveryPage[]): string =>
  [
    `# ${SITE_NAME}`,
    `> Documentation for AntiDrain, a browser-based EVM wallet rescue workspace: how to move the assets that are still on a compromised wallet to a safe address, step by step. Available in English and Russian.`,
    PRODUCT_LINE,
    ...llmsSections(pages),
    [
      '## Optional',
      `- [All pages as one Markdown file](${DOCS_ORIGIN}/${LLMS_FULL_FILE}): the complete text of every page, English first, then Russian`,
      `- [AntiDrain](${APP_ORIGIN}/): the rescue workspace itself`,
      `- [AntiDrain llms.txt](${APP_ORIGIN}/${LLMS_FILE}): the product's own index for language models`,
    ].join('\n'),
  ].join('\n\n') + '\n'

export interface MirroredPage extends PageRef {
  /** The page already passed through `markdownMirror`. */
  mirror: string
}

/**
 * `/llms-full.txt`: every page's mirror in one file, English pages first and then Russian, each in
 * sidebar order. The mirrors carry their own `Source:` line, so the file needs no table of contents
 * beyond saying where it ends one page and starts the next.
 */
export const renderLlmsFull = (pages: readonly MirroredPage[]): string => {
  const ordered = LLMS_LOCALE_ORDER.flatMap((lang) =>
    PAGE_SLUGS.map((slug) => pages.find((page) => page.lang === lang && page.slug === slug)).filter(
      (page): page is MirroredPage => page !== undefined,
    ),
  )
  const header = [
    `# ${SITE_NAME} — full text`,
    `> The complete documentation for AntiDrain as one Markdown file: every English page, then every Russian page. The index is ${DOCS_ORIGIN}/${LLMS_FILE}.`,
  ].join('\n\n')
  return `${header}\n\n---\n\n${ordered.map((page) => page.mirror.trim()).join('\n\n---\n\n')}\n`
}

/**
 * Every generated file, by path inside `dist/`, from a function that reads a source file (`en/faq.md`)
 * relative to `docs/`. The root picker has no mirror: it is a language chooser, not a page of text.
 */
export const discoveryFiles = (readSource: (relativePath: string) => string): Record<string, string> => {
  const files: Record<string, string> = {}
  const index: DiscoveryPage[] = []
  const mirrored: MirroredPage[] = []
  for (const lang of LOCALES) {
    for (const slug of PAGE_SLUGS) {
      const source = readSource(sourceFile(lang, slug))
      const title = frontmatterField(source, 'title')
      const description = frontmatterField(source, 'description') ?? ''
      if (!title) throw new Error(`discovery: ${sourceFile(lang, slug)} has no title in its frontmatter`)
      const mirror = markdownMirror(source, { title, canonicalUrl: canonicalUrl(lang, slug), lang })
      files[mirrorPath(lang, slug)] = mirror
      index.push({ lang, slug, title, description })
      mirrored.push({ lang, slug, mirror })
    }
  }
  files[LLMS_FILE] = renderLlmsTxt(index)
  files[LLMS_FULL_FILE] = renderLlmsFull(mirrored)
  return files
}
