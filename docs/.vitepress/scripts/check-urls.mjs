/**
 * Verifies the built site still serves every URL the live site serves — and what a crawler reads
 * about each one.
 *
 * The deployed URL list is derived from the GitBook `_book` output, so this is
 * a direct before/after comparison rather than an assumption about how
 * VitePress lays out its dist. Run after `vitepress build`.
 *
 * The page list is NOT repeated here — it comes from ../pages.ts, the same
 * module config.ts builds the sidebar from. It used to be a second copy, which
 * meant a page added to config.ts and forgotten here was never checked at all.
 * Which of those pages predate the GitBook migration is recorded once, in
 * check-slugs.mjs's POST_MIGRATION_PAGES; this check does not care, because
 * every page must resolve whatever its history.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { ALL_PAGE_URLS, CONTENT_PAGE_SLUGS, LOCALES, PAGE_SLUGS, sourceFile } from '../pages.ts'
import {
  APP_ID,
  DOCS_ORIGIN,
  LLMS_FILE,
  LLMS_FULL_FILE,
  ORGANIZATION_ID,
  WEBSITE_ID,
  alternatesFor,
  canonicalUrl,
  discoveryFiles,
  extractFaqItems,
  frontmatterField,
  jsonLdForPage,
  markdownMirror,
  mirrorPath,
  mirrorUrl,
  serializeJsonLd,
} from '../discovery.ts'

const SELF_TEST_FLAG = '--self-test'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = resolve(HERE, '../dist')
const DOCS = resolve(HERE, '../..')

/** Every URL the site must answer, and the file that must back it. */
export const expectedUrls = (locales, pages) => [
  ['/', 'index.html'],
  ...locales.flatMap((lang) => [
    [`/${lang}/`, `${lang}/index.html`],
    ...pages.flatMap((page) => [
      [`/${lang}/${page}/`, `${lang}/${page}/index.html`],
      // Legacy flat URL, redirect stub.
      [`/${lang}/${page}.html`, `${lang}/${page}.html`],
    ]),
  ]),
]

/**
 * The whole check, as a pure function of injected content.
 *
 * `fileExists` answers for a path inside dist; `entriesIn` lists a locale
 * directory. Injecting both is what lets the self-test exercise a missing page
 * and a shadowing stub without a build.
 *
 * Returns the number of URLs proved, and throws naming every problem.
 */
export const assertUrlContract = ({ locales, pages, fileExists, entriesIn }) => {
  const expected = expectedUrls(locales, pages)
  const missing = expected.filter(([, file]) => !fileExists(file))

  // Anything served that the old site did not have is fine, but an orphaned
  // top-level .html next to a directory of the same name would shadow it.
  const shadowed = []
  for (const lang of locales) {
    for (const entry of entriesIn(lang)) {
      if (!entry.endsWith('.html') || entry === 'index.html') continue
      const name = entry.replace(/\.html$/, '')
      if (!pages.includes(name)) shadowed.push(`${lang}/${entry}`)
    }
  }

  if (missing.length || shadowed.length) {
    const lines = []
    if (missing.length) {
      lines.push(`${missing.length} live URL(s) would 404 after this build:`, '')
      for (const [url, file] of missing) lines.push(`  ${url}  (expected ${file})`)
    }
    if (shadowed.length) lines.push('', `Unexpected stub file(s): ${shadowed.join(', ')}`)
    throw new Error(lines.join('\n'))
  }

  return expected.length
}

// ---------------------------------------------------------------------------------------------
// What a crawler reads: the sitemap's alternates, each page's structured data, the mirrors.
// ---------------------------------------------------------------------------------------------

const HTML_SPACE = /[ \t\n\f\r]/
const HTML_NAME_END = /[ \t\n\f\r/>]/

/** Parses attributes from a tag's attribute text, supporting double-quoted, single-quoted and unquoted values. */
const attributesOf = (source) => {
  const attrs = {}
  let i = 0
  while (i < source.length) {
    while (i < source.length && (HTML_SPACE.test(source[i]) || source[i] === '/')) i++
    if (i >= source.length) break
    const nameStart = i
    while (i < source.length && !HTML_NAME_END.test(source[i]) && !/[="']/.test(source[i])) i++
    const name = source.slice(nameStart, i).toLowerCase()
    if (!name) {
      i++
      continue
    }
    while (i < source.length && HTML_SPACE.test(source[i])) i++
    if (source[i] !== '=') {
      attrs[name] = ''
      continue
    }
    i++
    while (i < source.length && HTML_SPACE.test(source[i])) i++
    let value = ''
    if (source[i] === '"' || source[i] === "'") {
      const quote = source[i++]
      const valueStart = i
      while (i < source.length && source[i] !== quote) i++
      value = source.slice(valueStart, i)
      if (source[i] === quote) i++
    } else {
      const valueStart = i
      while (i < source.length && !HTML_SPACE.test(source[i]) && source[i] !== '>') i++
      value = source.slice(valueStart, i)
    }
    attrs[name] = value
  }
  return attrs
}

const SCRIPT_CLOSE = /<\/script[ \t\n\f\r]*>/i
const STYLE_CLOSE = /<\/style[ \t\n\f\r]*>/i
const TITLE_CLOSE = /<\/title[ \t\n\f\r]*>/i
const RAW_BODY_CLOSE = { script: SCRIPT_CLOSE, style: STYLE_CLOSE, title: TITLE_CLOSE }

/**
 * Reads an opening HTML tag `<name …>` starting at `lt`, advancing past quoted attributes so
 * `<div data-example="<script>">` is consumed as one tag and never exposes `<script>` inside it.
 * Uses HTML5 ASCII whitespace (`[ \t\n\f\r]`) so non-ASCII characters like U+1680 stay part of
 * the tag name instead of splitting `<script -card>` into `script`.
 */
const readStartTagAt = (html, lt) => {
  let pos = lt + 1
  if (pos >= html.length || !/[A-Za-z]/.test(html[pos])) return null
  const nameStart = pos
  while (pos < html.length && !HTML_NAME_END.test(html[pos])) pos++
  const name = html.slice(nameStart, pos).toLowerCase()
  if (pos >= html.length) return null
  const attrStart = pos
  let quote = null
  while (pos < html.length) {
    const ch = html[pos]
    if (quote) {
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '>') {
      break
    }
    pos++
  }
  if (pos >= html.length) return null
  const attrEnd = html[pos - 1] === '/' ? pos - 1 : pos
  return { name, attrRaw: html.slice(attrStart, attrEnd), start: lt, end: pos + 1 }
}

const skipRawBody = (html, tag) => {
  const closePattern = RAW_BODY_CLOSE[tag.name]
  if (!closePattern) return tag.end
  const closeMatch = closePattern.exec(html.slice(tag.end))
  return closeMatch ? tag.end + closeMatch.index + closeMatch[0].length : html.length
}

/** The inner HTML of the first real `<head>` element (ending at `</head>` or an implied close at `<body>`), skipping HTML comments, quoted attributes and `<script>`/`<style>`/`<title>` text. */
const headOf = (html) => {
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) return ''
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? html.length : end + 3
      continue
    }
    const tag = readStartTagAt(html, lt)
    if (!tag) {
      i = lt + 1
      continue
    }
    if (tag.name === 'head') {
      let cursor = tag.end
      while (cursor < html.length) {
        const nextLt = html.indexOf('<', cursor)
        if (nextLt === -1) return html.slice(tag.end)
        if (html.startsWith('<!--', nextLt)) {
          const end = html.indexOf('-->', nextLt + 4)
          cursor = end === -1 ? html.length : end + 3
          continue
        }
        if (/^<\/head[ \t\n\f\r]*>/i.test(html.slice(nextLt))) return html.slice(tag.end, nextLt)
        const inner = readStartTagAt(html, nextLt)
        if (inner) {
          if (inner.name === 'body') return html.slice(tag.end, nextLt)
          cursor = RAW_BODY_CLOSE[inner.name] ? skipRawBody(html, inner) : inner.end
        } else {
          cursor = nextLt + 1
        }
      }
      return html.slice(tag.end)
    }
    i = RAW_BODY_CLOSE[tag.name] ? skipRawBody(html, tag) : tag.end
  }
  return ''
}

/** Quote-aware start-tag scanner that skips HTML comments, quoted attributes on every tag, and `<script>`/`<style>`/`<title>` text. */
const scanStartTags = (html, tagName) => {
  const target = tagName.toLowerCase()
  const results = []
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) break
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? html.length : end + 3
      continue
    }
    const tag = readStartTagAt(html, lt)
    if (!tag) {
      i = lt + 1
      continue
    }
    if (tag.name === target) {
      results.push({ start: tag.start, end: tag.end, attributes: attributesOf(tag.attrRaw) })
    }
    i = RAW_BODY_CLOSE[tag.name] && tag.name !== target ? skipRawBody(html, tag) : tag.end
  }
  return results
}

/** Every `<name …>` tag in the text, as its attributes. */
const tagsOf = (html, name) => scanStartTags(html, name).map((tag) => tag.attributes)

const LANGUAGES = ['en', 'ru', 'x-default']

/**
 * The sitemap's `<url>` entries: its address and each alternate it declares. Read as text rather
 * than parsed, because the file is one machine-written line and what matters is exactly what that
 * line says — including a language declared twice, which a parsed map would quietly collapse.
 */
export const readSitemap = (xml) =>
  [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, block]) => ({
    loc: /<loc>([^<]*)<\/loc>/.exec(block)?.[1] ?? '',
    alternates: [...block.matchAll(/<xhtml:link\b([^>]*)\/?>/g)].map(([, attributes]) => attributesOf(attributes)),
  }))

/** The source path `alternatesFor` reads for a sitemap address (`…/en/faq/` is `en/faq/index.md`). */
const sourceOfLoc = (loc) => {
  const path = loc.startsWith(DOCS_ORIGIN) ? loc.slice(DOCS_ORIGIN.length) : loc
  return path === '/' ? 'index.md' : `${path.replace(/^\//, '')}${path.endsWith('/') ? 'index' : ''}.md`
}

/** The built file behind a page address (`…/en/faq/` is `en/faq/index.html`). */
const htmlOfLoc = (loc) => `${loc.slice(DOCS_ORIGIN.length + 1)}index.html`

/**
 * The sitemap must list every page once, and each page must carry exactly one alternate per
 * language — `en`, `ru` and `x-default` — each pointing at a page that is itself in the sitemap, one
 * of them at the page itself. VitePress groups pages by file name per locale folder, and the root
 * picker shares its name with both locale indexes, which once wrote `hreflang="en"` twice on the
 * English home; a crawler that finds a language declared twice may discard the whole set.
 *
 * Each tuple is also held to `alternatesFor`, the function that writes the page's own head, so an
 * alternate that points at some other page — which the sitemap does list — is still wrong.
 */
export const sitemapProblems = (xml, pageUrls) => {
  const problems = []
  const entries = readSitemap(xml)
  const expected = pageUrls.map((url) => `${DOCS_ORIGIN}${url}`)
  const locs = new Set(entries.map(({ loc }) => loc))
  for (const url of expected) if (!locs.has(url)) problems.push(`sitemap.xml does not list ${url}`)
  for (const loc of locs) {
    if (!expected.includes(loc)) problems.push(`sitemap.xml lists ${loc}, which is not a page`)
    if (entries.filter((entry) => entry.loc === loc).length > 1) problems.push(`sitemap.xml lists ${loc} more than once`)
  }
  for (const { loc, alternates } of entries) {
    const languages = alternates.map(({ hreflang }) => hreflang)
    for (const language of LANGUAGES) {
      const count = languages.filter((candidate) => candidate === language).length
      if (count !== 1) problems.push(`${loc} declares hreflang="${language}" ${count} times in sitemap.xml, not once`)
    }
    for (const language of languages.filter((candidate) => !LANGUAGES.includes(candidate))) {
      problems.push(`${loc} declares an unexpected hreflang="${language}" in sitemap.xml`)
    }
    for (const alternate of alternates) {
      if (alternate.rel !== 'alternate') problems.push(`${loc} has a sitemap link whose rel is "${alternate.rel}", not "alternate"`)
      if (!locs.has(alternate.href)) problems.push(`${loc} points hreflang="${alternate.hreflang}" at ${alternate.href}, which is not in sitemap.xml`)
    }
    if (!alternates.some(({ href }) => href === loc)) problems.push(`${loc} does not list itself among its sitemap alternates`)
    const peers = alternatesFor(sourceOfLoc(loc))
    if (!peers) {
      problems.push(`${loc} is in sitemap.xml but is not a page whose locale peers are known`)
      continue
    }
    for (const alternate of alternates) {
      if (LANGUAGES.includes(alternate.hreflang) && alternate.href !== peers[alternate.hreflang]) {
        problems.push(`${loc} points hreflang="${alternate.hreflang}" at ${alternate.href} in sitemap.xml, expected ${peers[alternate.hreflang]}`)
      }
    }
  }
  return problems
}

/** A built page's canonical link and hreflang alternates, as its `<head>` writes them. */
export const headLinks = (html) => {
  const links = tagsOf(headOf(html), 'link')
  return {
    canonical: links.filter((link) => link.rel === 'canonical').map((link) => link.href),
    alternates: links.filter((link) => link.rel === 'alternate' && link.hreflang !== undefined).map((link) => ({ hreflang: link.hreflang, href: link.href })),
  }
}

/** The canonical URL and alternates a built page's head owes, from the functions that write them. */
const expectedHeadLinks = (page) =>
  page.kind === 'root'
    ? { canonical: `${DOCS_ORIGIN}/`, alternates: alternatesFor('index.md') }
    : { canonical: canonicalUrl(page.lang, page.slug), alternates: alternatesFor(`${page.lang}/${page.slug === '' ? 'index' : `${page.slug}/index`}.md`) }

/** One page's head links against what the page owes: exactly one canonical, exactly one alternate per language. */
const headLinkProblems = (label, html, { canonical, alternates }) => {
  const problems = []
  const seen = headLinks(html)
  if (seen.canonical.length !== 1) problems.push(`${label} has ${seen.canonical.length} <link rel="canonical">, not one`)
  else if (seen.canonical[0] !== canonical) problems.push(`${label} says its canonical URL is ${seen.canonical[0]}, not ${canonical}`)
  for (const language of LANGUAGES) {
    const hrefs = seen.alternates.filter((link) => link.hreflang === language).map((link) => link.href)
    if (hrefs.length !== 1) problems.push(`${label}'s head declares hreflang="${language}" ${hrefs.length} times, not once`)
    else if (hrefs[0] !== alternates[language]) problems.push(`${label}'s head points hreflang="${language}" at ${hrefs[0]}, not ${alternates[language]}`)
  }
  for (const link of seen.alternates.filter((candidate) => !LANGUAGES.includes(candidate.hreflang))) {
    problems.push(`${label}'s head declares an unexpected hreflang="${link.hreflang}"`)
  }
  return problems
}

/**
 * The sitemap's tuple for every page against the page's own built head: the canonical link must be
 * the address the sitemap lists, and every hreflang alternate must be the same one in both places.
 * The sitemap and the head are written by the same function, but by two different hooks, and a
 * sitemap that says one thing while the page says another is the pair a crawler discards.
 */
export const sitemapHeadProblems = (xml, readHtml) => {
  const problems = []
  for (const { loc, alternates } of readSitemap(xml)) {
    const file = htmlOfLoc(loc)
    const html = readHtml(file)
    if (html === undefined) {
      problems.push(`${file} was not generated, so its sitemap entry ${loc} has no head to compare with`)
      continue
    }
    const seen = headLinks(html)
    if (seen.canonical[0] !== loc) problems.push(`${loc} is listed in sitemap.xml but ${file} says its canonical URL is ${seen.canonical[0] ?? 'nothing'}`)
    for (const language of LANGUAGES) {
      const inSitemap = alternates.filter((alternate) => alternate.hreflang === language).map((alternate) => alternate.href)
      const inHead = seen.alternates.filter((alternate) => alternate.hreflang === language).map((alternate) => alternate.href)
      if (inSitemap.join() !== inHead.join()) {
        problems.push(`${loc}: sitemap.xml says hreflang="${language}" is ${inSitemap.join(', ') || 'missing'} but ${file}'s head says ${inHead.join(', ') || 'missing'}`)
      }
    }
  }
  return problems
}

/** Extracts every `<script>` element whose parsed `type` is `application/ld+json`, skipping comments and quoted attributes on other tags. */
const readJsonLdScripts = (html) => {
  const scripts = []
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) break
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? html.length : end + 3
      continue
    }
    const tag = readStartTagAt(html, lt)
    if (!tag) {
      i = lt + 1
      continue
    }
    if (tag.name === 'style' || tag.name === 'title') {
      i = skipRawBody(html, tag)
      continue
    }
    if (tag.name !== 'script') {
      i = tag.end
      continue
    }
    const attributes = attributesOf(tag.attrRaw)
    const closeMatch = SCRIPT_CLOSE.exec(html.slice(tag.end))
    const bodyEnd = closeMatch ? tag.end + closeMatch.index : html.length
    if (/^application\/ld\+json(?:\s*;|$)/i.test((attributes.type ?? '').trim())) {
      scripts.push(html.slice(tag.end, bodyEnd))
    }
    i = closeMatch ? bodyEnd + closeMatch[0].length : html.length
  }
  return scripts
}

/** The JSON-LD graph nodes of a page, or the reason they could not be read. */
const readGraph = (html) => {
  const scripts = readJsonLdScripts(html)
  if (scripts.length === 0) return { scripts: 0, nodes: [] }
  const parsed = []
  for (const text of scripts) {
    try {
      parsed.push(JSON.parse(text))
    } catch (error) {
      return { scripts: scripts.length, nodes: [], error: error instanceof Error ? error.message : String(error) }
    }
  }
  return { scripts: scripts.length, nodes: parsed.flatMap((document) => document['@graph'] ?? [document]), documents: parsed }
}

/** The node types a page must carry. The FAQ is the only page with an `FAQPage`. */
const expectedNodeTypes = (page) => {
  if (page.kind === 'root') return ['WebSite']
  if (page.slug === '') return ['WebSite', 'TechArticle']
  return page.slug === 'faq' ? ['TechArticle', 'BreadcrumbList', 'FAQPage'] : ['TechArticle', 'BreadcrumbList']
}

const filled = (value) => typeof value === 'string' && value.trim() !== ''

/** The BreadcrumbList's items: sequential positions, a name each, and the canonical docs home then the page. */
const breadcrumbProblems = (label, node, page) => {
  const items = node.itemListElement
  if (!Array.isArray(items) || items.length === 0) return [`${label}: the BreadcrumbList has no items`]
  const targets = [canonicalUrl(page.lang, ''), canonicalUrl(page.lang, page.slug)]
  const problems = []
  if (items.length !== targets.length) problems.push(`${label}: the BreadcrumbList has ${items.length} items, not ${targets.length}`)
  items.forEach((item, index) => {
    const at = `the BreadcrumbList's item ${index + 1}`
    if (item?.['@type'] !== 'ListItem') problems.push(`${label}: ${at} is not a ListItem`)
    if (item?.position !== index + 1) problems.push(`${label}: ${at} has position ${JSON.stringify(item?.position)}, not ${index + 1}`)
    if (!filled(item?.name)) problems.push(`${label}: ${at} has no name`)
    if (item?.item !== targets[index]) problems.push(`${label}: ${at} points at ${JSON.stringify(item?.item)}, not ${targets[index]}`)
  })
  return problems
}

/** The FAQPage's questions: each with a name and an answer text, and — when the source is given — the source's. */
const faqProblems = (label, node, page, faqItems) => {
  const entity = node.mainEntity
  if (!Array.isArray(entity) || entity.length === 0) return [`${label}: the FAQPage has no questions`]
  const problems = []
  entity.forEach((question, index) => {
    const at = `the FAQPage's question ${index + 1}`
    if (question?.['@type'] !== 'Question') problems.push(`${label}: ${at} is not a Question`)
    if (!filled(question?.name)) problems.push(`${label}: ${at} has no name`)
    if (question?.acceptedAnswer?.['@type'] !== 'Answer' || !filled(question.acceptedAnswer.text)) problems.push(`${label}: ${at} has no acceptedAnswer text`)
  })
  if (node.url !== canonicalUrl(page.lang, page.slug)) problems.push(`${label}: the FAQPage's url is ${node.url}`)
  if (faqItems) {
    if (entity.length !== faqItems.length) problems.push(`${label}: the FAQPage has ${entity.length} questions, the FAQ source has ${faqItems.length}`)
    faqItems.forEach((item, index) => {
      if (entity[index]?.name !== item.question) problems.push(`${label}: the FAQPage's question ${index + 1} is ${JSON.stringify(entity[index]?.name)}, the source says ${JSON.stringify(item.question)}`)
      if (entity[index]?.acceptedAnswer?.text !== item.answer) problems.push(`${label}: the FAQPage's answer ${index + 1} is not the source's answer to ${JSON.stringify(item.question)}`)
    })
  }
  return problems
}

/**
 * One built page's discovery markup, against what that page must say. `page` is `{ kind: 'root' }`,
 * `{ kind: 'page', lang, slug }` or `{ kind: 'notFound' }`. `faqItems` are the questions parsed from
 * the FAQ's source; without them the FAQ's questions are checked for shape only.
 *
 * - Every page: one robots meta — `noindex, nofollow` on the 404 and an indexable one everywhere else.
 * - The 404: no JSON-LD and no Markdown alternate. A "not found" page that describes itself as an
 *   article would be structured data about a page that is not there.
 * - Every other page: one canonical link and one hreflang alternate per language, each the one the
 *   page owes; JSON-LD that parses, with exactly the node types it owes, each once (`FAQPage` on
 *   `faq` and nowhere else); every field those nodes owe — the FAQ's questions and answers, the
 *   breadcrumb's positions and targets, the article's headline, description, language and url; the
 *   product's `@id`s spelled exactly as the site spells them; and — on every page but the root
 *   picker — a `<link rel="alternate" type="text/markdown">` to its own mirror.
 */
export const pageDiscoveryProblems = (page, html, { faqItems } = {}) => {
  const label = page.kind === 'root' ? '/' : page.kind === 'notFound' ? '404.html' : `/${page.lang}/${page.slug === '' ? '' : `${page.slug}/`}`
  const problems = []
  const head = headOf(html)
  const robotsTags = tagsOf(head, 'meta').filter((tag) => (tag.name ?? '').toLowerCase() === 'robots')
  const robots = robotsTags[0]
  const headMarkdownLinks = tagsOf(head, 'link').filter((tag) => (tag.type ?? '').toLowerCase() === 'text/markdown')
  const allMarkdownLinks = tagsOf(html, 'link').filter((tag) => (tag.type ?? '').toLowerCase() === 'text/markdown')
  const graph = readGraph(html)

  if (!robots) problems.push(`${label} has no robots meta`)
  else if (robotsTags.length > 1) problems.push(`${label} has ${robotsTags.length} robots metas, not one`)
  else if (page.kind === 'notFound' && robots.content !== 'noindex, nofollow') problems.push(`${label} says robots "${robots.content}", not "noindex, nofollow"`)
  else if (page.kind !== 'notFound' && /noindex|nofollow/.test(robots.content)) problems.push(`${label} is indexable but says robots "${robots.content}"`)

  if (page.kind === 'notFound') {
    if (graph.scripts > 0) problems.push(`${label} carries JSON-LD, but a page that says "not found" describes nothing`)
    if (allMarkdownLinks.length > 0) problems.push(`${label} points at a Markdown mirror it does not have`)
    return problems
  }

  problems.push(...headLinkProblems(label, html, expectedHeadLinks(page)))

  if (graph.error) return [...problems, `${label} has JSON-LD that does not parse — ${graph.error}`]
  if (graph.scripts === 0) return [...problems, `${label} has no JSON-LD`]
  if (graph.scripts > 1) problems.push(`${label} carries ${graph.scripts} JSON-LD scripts, not one`)
  const types = graph.nodes.map((node) => node['@type'])
  const owed = expectedNodeTypes(page)
  for (const type of owed) if (!types.includes(type)) problems.push(`${label} has no ${type} in its JSON-LD`)
  for (const type of new Set(types)) {
    if (!owed.includes(type)) problems.push(`${label} carries a ${type} in its JSON-LD, which this page does not owe`)
    const count = types.filter((candidate) => candidate === type).length
    if (count > 1) problems.push(`${label} carries ${count} ${type} nodes in its JSON-LD, not one`)
  }
  for (const document of graph.documents) {
    if (document['@context'] !== 'https://schema.org') problems.push(`${label} has JSON-LD whose @context is ${JSON.stringify(document['@context'])}`)
  }
  for (const node of graph.nodes) {
    if (node['@type'] === 'WebSite') {
      if (node['@id'] !== WEBSITE_ID) problems.push(`${label}: the WebSite's @id is ${node['@id']}, not ${WEBSITE_ID}`)
      if (node.publisher?.['@id'] !== ORGANIZATION_ID) problems.push(`${label}: the WebSite's publisher is not ${ORGANIZATION_ID}`)
      for (const field of ['name', 'url']) if (!filled(node[field])) problems.push(`${label}: the WebSite has no ${field}`)
    }
    if (node['@type'] === 'TechArticle') {
      for (const field of ['headline', 'description', 'inLanguage', 'url']) {
        if (!filled(node[field])) problems.push(`${label}: the TechArticle has no ${field}`)
      }
      if (node.publisher?.['@id'] !== ORGANIZATION_ID) problems.push(`${label}: the TechArticle's publisher is not ${ORGANIZATION_ID}`)
      if (node.about?.['@id'] !== APP_ID) problems.push(`${label}: the TechArticle is not about ${APP_ID}`)
      if (node.isPartOf?.['@id'] !== WEBSITE_ID) problems.push(`${label}: the TechArticle is not part of ${WEBSITE_ID}`)
      if (page.kind === 'page') {
        if (node.url !== canonicalUrl(page.lang, page.slug)) problems.push(`${label}: the TechArticle's url is ${node.url}`)
        if (node.inLanguage !== page.lang) problems.push(`${label}: the TechArticle's inLanguage is ${JSON.stringify(node.inLanguage)}, not ${page.lang}`)
        if (node['@id'] !== `${canonicalUrl(page.lang, page.slug)}#article`) problems.push(`${label}: the TechArticle's @id is ${node['@id']}`)
      }
    }
    if (node['@type'] === 'BreadcrumbList' && page.kind === 'page') problems.push(...breadcrumbProblems(label, node, page))
    if (node['@type'] === 'FAQPage' && page.kind === 'page') problems.push(...faqProblems(label, node, page, faqItems))
  }

  if (page.kind === 'root') {
    if (allMarkdownLinks.length > 0) problems.push(`${label} points at a Markdown mirror, and the picker has none`)
  } else {
    const href = mirrorUrl(page.lang, page.slug)
    if (!headMarkdownLinks.some((link) => link.rel === 'alternate' && link.href === href)) {
      problems.push(`${label} has no <link rel="alternate" type="text/markdown" href="${href}">`)
    }
    if (headMarkdownLinks.length > 1) problems.push(`${label} has ${headMarkdownLinks.length} Markdown mirror links, not one`)
  }
  return problems
}

// ---------------------------------------------------------------------------------------------
// Route-managed head data: what VitePress's client router swaps on every navigation
// ---------------------------------------------------------------------------------------------

/** A head entry as the HTML tag it renders to, so the same checks read the page data and the page. */
const headEntryToHtml = ([tag, attributes = {}, inner]) => {
  const written = Object.entries(attributes).map(([name, value]) => ` ${name}="${String(value).replaceAll('"', '&quot;')}"`).join('')
  return tag === 'script' ? `<script${written}>${inner ?? ''}</script>` : `<${tag}${written}>`
}

/** `JSON.parse(` and a string literal: 'single', "double" or `template` (which holds no `${` — esbuild escapes it). */
const PAGE_DATA_LITERAL = /JSON\.parse\(('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.|\$(?!\{))*`)\)/

/**
 * The `frontmatter.head` a built page-data chunk carries, or the reason it could not be read. The
 * chunk holds the page data as `JSON.parse(<a JavaScript string literal>)`; the literal is matched
 * as exactly that and decoded as a string, never run as code.
 */
export const readManagedHead = (chunk) => {
  const literal = PAGE_DATA_LITERAL.exec(chunk)
  if (!literal) return { error: 'has no JSON.parse page data' }
  try {
    const data = JSON.parse(runInNewContext(literal[1]))
    return Array.isArray(data?.frontmatter?.head) ? { head: data.frontmatter.head } : { error: 'carries no frontmatter.head' }
  } catch (error) {
    return { error: `has page data that does not parse — ${error instanceof Error ? error.message : String(error)}` }
  }
}

/** The tags only a crawler reads, in a head: the robots meta, the Markdown mirror link and the JSON-LD script. */
const discoverySignature = (head) =>
  JSON.stringify(
    head.filter(
      ([tag, attributes]) =>
        (tag === 'meta' && attributes?.name === 'robots') || (tag === 'link' && attributes?.type === 'text/markdown') || (tag === 'script' && attributes?.type === 'application/ld+json'),
    ),
  )

/** The two tags that name a page, and so the two a client-side navigation must change. */
const identityOf = (head) => ({
  mirror: JSON.stringify(head.filter(([tag, attributes]) => tag === 'link' && attributes?.type === 'text/markdown')),
  graph: JSON.stringify(head.filter(([tag, attributes]) => tag === 'script' && attributes?.type === 'application/ld+json')),
})

/** The navigations the router makes between managed heads: the picker to a FAQ, and a FAQ to Safety, in each language. */
const NAVIGATIONS = [
  ['/', '/en/faq/'],
  ['/en/faq/', '/en/safety/'],
  ['/', '/ru/faq/'],
  ['/ru/faq/', '/ru/safety/'],
]

/**
 * Route-managed head data, per page address. Besides the page checks, each navigation above must
 * change the Markdown mirror link and the JSON-LD graph: two pages that carry the same managed entry
 * give the router nothing to swap, and the reader keeps the previous page's structured data.
 */
export const managedHeadProblems = (headsByLoc) => {
  const problems = []
  for (const [from, to] of NAVIGATIONS) {
    const before = headsByLoc.get(`${DOCS_ORIGIN}${from}`)
    const after = headsByLoc.get(`${DOCS_ORIGIN}${to}`)
    if (!before || !after) {
      problems.push(`page data for ${from} or ${to} was not read, so the navigation between them was NOT checked`)
      continue
    }
    const [a, b] = [identityOf(before), identityOf(after)]
    if (a.graph === b.graph) problems.push(`navigating ${from} → ${to} does not change the managed JSON-LD: both pages carry the same one`)
    if (a.mirror === b.mirror) problems.push(`navigating ${from} → ${to} does not change the managed Markdown mirror link`)
    if (discoverySignature(before) === discoverySignature(after)) problems.push(`${from} and ${to} carry identical managed discovery head data`)
  }
  return problems
}

/**
 * `{ page, label, chunk }` for every page, the built page-data chunk as text (or `undefined` when it
 * is missing): each one's managed head must hold what the page owes — robots, canonical, hreflang,
 * the Markdown mirror link and the JSON-LD — and the 404, which VitePress renders from a fixed stub
 * outside the managed path, must carry none of it there.
 */
export const pageDataHeadProblems = (entries, { faqItemsOf } = {}) => {
  const problems = []
  const heads = new Map()
  for (const { page, label, chunk } of entries) {
    if (chunk === undefined) {
      problems.push(`the page-data chunk of ${label} was not generated`)
      continue
    }
    const managed = readManagedHead(chunk)
    if (managed.error) {
      problems.push(`the page-data chunk of ${label} ${managed.error}`)
      continue
    }
    heads.set(`${DOCS_ORIGIN}${label}`, managed.head)
    const html = `<head>${managed.head.map(headEntryToHtml).join('\n')}</head>`
    for (const problem of pageDiscoveryProblems(page, html, { faqItems: faqItemsOf?.(page) })) problems.push(`page data: ${problem}`)
  }
  return [...problems, ...managedHeadProblems(heads)]
}

// ---------------------------------------------------------------------------------------------
// The generated text files
// ---------------------------------------------------------------------------------------------

const PAGE_URL_SET = new Set(ALL_PAGE_URLS)
const QUOTE_PREFIX = /^((?:\s{0,3}>\s?)*)/
const LINK_LABEL = String.raw`\[(?:\\.|[^\\[\]])+\]`
const LINK_DEST_TOKEN = String.raw`(?:<(?:\\.|[^<>\r\n\\])*>|[^\s<>]+)`
const OPTIONAL_TITLE_END = String.raw`(?:[ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?[ \t]*$`
const LINK_DEFINITION_INLINE = new RegExp(`^((?:\\s{0,3}>\\s?)*\\s{0,3}${LINK_LABEL}:[ \\t]*)(${LINK_DEST_TOKEN})(${OPTIONAL_TITLE_END})`)
const LINK_DEFINITION_OPEN = new RegExp(`^((?:\\s{0,3}>\\s?)*)\\s{0,3}${LINK_LABEL}:[ \\t]*$`)
const LINK_DEFINITION_NEXT = new RegExp(`^(\\s*)(${LINK_DEST_TOKEN})(${OPTIONAL_TITLE_END})`)
const BLOCK_INTERRUPT = /^\s{0,3}(?:#{1,6}(?:\s|$)|(?:[-*_][ \t]*){3,}$|(?:[-*+]|\d+[.)])[ \t]+)/
const MIRROR_HEADER = /^# .+\n\nSource: (.*)\nLanguage: (.*)\n\n([\s\S]*)$/

const unwrapTarget = (target) =>
  (target.startsWith('<') ? target.slice(1, -1) : target).replace(/\\([!"#$%&'()*+,-./:;<=>?@[\\\]^_`{|}~])/g, '$1')
const quoteDepth = (prefix) => (prefix.match(/>/g) ?? []).length

const isValidLinkDestination = (rawTarget) => {
  if (rawTarget.startsWith('<')) return /^<(?:\\.|[^<>\r\n\\])*>$/.test(rawTarget)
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

const extractInlineLinkTargets = (segment) => {
  const found = []
  let i = 0
  while (i < segment.length) {
    const at = segment.indexOf('](', i)
    if (at === -1) break
    let pos = at + 2
    while (pos < segment.length && /[ \t]/.test(segment[pos])) pos++
    const targetStart = pos
    if (segment[pos] === '<') {
      pos++
      while (pos < segment.length) {
        if (segment[pos] === '\\' && pos + 1 < segment.length) {
          pos += 2
          continue
        }
        if (segment[pos] === '<' || segment[pos] === '\n' || segment[pos] === '\r') break
        if (segment[pos] === '>') {
          pos++
          break
        }
        pos++
      }
    } else {
      let depth = 0
      while (pos < segment.length) {
        const ch = segment[pos]
        if (ch === '\\' && pos + 1 < segment.length) {
          pos += 2
          continue
        }
        if (/[ \t\r\n]/.test(ch)) break
        if (ch === '(') depth++
        else if (ch === ')') {
          if (depth === 0) break
          depth--
        }
        pos++
      }
      if (depth !== 0) {
        i = at + 2
        continue
      }
    }
    const rawTarget = segment.slice(targetStart, pos)
    const afterTarget = pos
    while (pos < segment.length && /[ \t]/.test(segment[pos])) pos++
    if (pos < segment.length && segment[pos] !== ')') {
      const opener = segment[pos]
      const closer = opener === '"' ? '"' : opener === "'" ? "'" : opener === '(' ? ')' : null
      if (!closer || pos === afterTarget) {
        i = at + 2
        continue
      }
      pos++
      while (pos < segment.length && segment[pos] !== closer) {
        if (segment[pos] === '\\' && pos + 1 < segment.length) pos += 2
        else pos++
      }
      if (pos >= segment.length) {
        i = at + 2
        continue
      }
      pos++
      while (pos < segment.length && /[ \t]/.test(segment[pos])) pos++
    }
    if (segment[pos] === ')' && rawTarget && isValidLinkDestination(rawTarget)) {
      found.push(unwrapTarget(rawTarget))
      i = pos + 1
    } else {
      i = at + 2
    }
  }
  return found
}

const stripQuoteDepth = (line, depth) => {
  let rest = line
  for (let i = 0; i < depth; i++) {
    const match = /^\s{0,3}>\s?/.exec(rest)
    if (!match) return null
    rest = rest.slice(match[0].length)
  }
  return rest
}

const openFence = (line) => {
  const prefix = QUOTE_PREFIX.exec(line)?.[1] ?? ''
  const rest = line.slice(prefix.length)
  const match = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(rest)
  if (!match) return null
  const [, marker, info] = match
  if (marker[0] === '`' && info.includes('`')) return null
  return { marker, depth: quoteDepth(prefix) }
}

const checkFenceLine = (line, fence) => {
  const inner = stripQuoteDepth(line, fence.depth)
  if (inner === null) return 'exited'
  const close = /^\s{0,3}(`{3,}|~{3,})[ \t]*$/.exec(inner)
  if (close && close[1][0] === fence.marker[0] && close[1].length >= fence.marker.length) {
    return 'closing'
  }
  return 'inside'
}

/** Every link target a mirror writes — inline, image and reference definition (including blockquoted, escaped-label and multiline) — outside fenced code and inline code. */
export const mirrorLinks = (text) => {
  const targets = []
  let fence = null
  let pendingDefinitionDepth = null
  for (const line of text.split('\n')) {
    if (fence !== null) {
      const state = checkFenceLine(line, fence)
      if (state === 'closing') {
        fence = null
        continue
      }
      if (state === 'inside') continue
      fence = null
    }
    const opened = openFence(line)
    if (opened !== null) {
      pendingDefinitionDepth = null
      fence = opened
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
          targets.push(unwrapTarget(nextMatch[2]))
          continue
        }
      }
    }
    const definition = LINK_DEFINITION_INLINE.exec(line)
    if (definition && isValidLinkDestination(definition[2])) {
      targets.push(unwrapTarget(definition[2]))
      continue
    }
    const openedDefinition = LINK_DEFINITION_OPEN.exec(line)
    if (openedDefinition) {
      pendingDefinitionDepth = quoteDepth(openedDefinition[1])
      continue
    }
    for (const part of line.split(/(`+[^`]*`+)/).filter((_, index) => index % 2 === 0)) {
      for (const target of extractInlineLinkTargets(part)) targets.push(target)
    }
  }
  return targets
}

/**
 * Why a link in a mirror does not resolve, or `null` when it does. A mirror is read away from the
 * page it came from — alone, or as one of thirty in `llms-full.txt` — so a relative or
 * protocol-relative link has nothing to be relative to. A link to a docs page must be that page's
 * canonical directory address and, when it names a fragment, a fragment the built page has; any
 * other docs address must be a file the build wrote. `exists(path)` and `anchorsOf(pathname)` read
 * the build.
 */
const mirrorLinkProblem = (target, { exists, anchorsOf }) => {
  if (/^(?:mailto|tel):/i.test(target)) return null
  if (target.startsWith('//')) return 'is a protocol-relative link, not an absolute URL'
  if (!/^[a-z][a-z0-9+.-]*:/i.test(target)) return 'is a relative link, and a mirror has no page for it to be relative to'
  let url
  try {
    url = new URL(target)
  } catch {
    return 'is not a URL'
  }
  if (url.origin !== DOCS_ORIGIN) return null
  if (PAGE_URL_SET.has(url.pathname)) {
    if (!url.hash) return null
    const fragment = decodeURIComponent(url.hash.slice(1))
    const anchors = anchorsOf(url.pathname)
    if (!anchors?.has(fragment)) return `names #${fragment}, which ${url.pathname} does not have`
    return null
  }
  if (url.pathname.endsWith('/index.html')) {
    const canonicalPath = url.pathname.slice(0, -'index.html'.length)
    if (PAGE_URL_SET.has(canonicalPath)) {
      if (url.hash) {
        const fragment = decodeURIComponent(url.hash.slice(1))
        if (!anchorsOf(canonicalPath)?.has(fragment)) {
          return `uses /index.html and names #${fragment}, which ${canonicalPath} does not have`
        }
      }
      return `uses /index.html instead of the page's canonical directory URL ${canonicalPath}`
    }
  }
  if (/^\/(?:ru|en)(?:\/[a-z0-9-]+)?$/.test(url.pathname)) return 'is a page address without its trailing slash, which redirects'
  if (/^\/(?:ru|en)\/[a-z0-9-]+\.html$/.test(url.pathname)) return 'is a legacy .html redirect stub, not the page\'s canonical directory URL'
  if (!exists(decodeURIComponent(url.pathname.slice(1)))) return 'points at a file the build did not write'
  if (url.hash) return 'names a fragment on a non-page file'
  return null
}

/**
 * The generated text files, held to what their sources render to. `read(path)` gives a built file's
 * text or `undefined` when it is missing; `context.expected` is `discoveryFiles` run over the
 * sources, `exists(path)` asks whether the build wrote a file, `anchorsOf(pathname)` gives the ids a
 * built page has.
 *
 * - A mirror per page: a title, then the `Source:` and `Language:` lines naming its own page, then a
 *   body — and that body is the rendered one, not a title and a source line, and not a prefix of it.
 *   Every link in it is absolute and resolves, fragment included.
 * - `llms.txt` linking every mirror.
 * - `llms-full.txt` holding every mirror whole, English before Russian — not merely each one's
 *   `Source:` line, which a file cut off mid-page would still carry.
 */
export const generatedFileProblems = (read, { expected, exists, anchorsOf }) => {
  const problems = []
  const need = (path) => {
    const text = read(path)
    if (text === undefined) problems.push(`${path} was not generated`)
    else if (text.trim() === '') problems.push(`${path} is empty`)
    return text?.trim() ? text : undefined
  }
  const differs = (path, text) => {
    const wanted = expected[path]
    if (wanted === undefined) problems.push(`${path} is not a file its sources render to`)
    else if (text !== wanted) {
      problems.push(`${path} is ${text.length < wanted.length ? 'truncated' : 'not the rendered text'}: ${text.length} characters, its sources render to ${wanted.length}`)
    }
  }
  const llms = need(LLMS_FILE)
  const full = need(LLMS_FULL_FILE)
  if (llms !== undefined) differs(LLMS_FILE, llms)
  if (full !== undefined) differs(LLMS_FULL_FILE, full)
  const positions = []
  for (const lang of ['en', 'ru']) {
    for (const slug of PAGE_SLUGS) {
      const path = mirrorPath(lang, slug)
      const mirror = need(path)
      const source = canonicalUrl(lang, slug)
      if (mirror !== undefined) {
        const header = MIRROR_HEADER.exec(mirror)
        if (!mirror.startsWith('# ')) problems.push(`${path} does not start with a title`)
        else if (!header) problems.push(`${path} does not carry the title, Source and Language lines a mirror starts with`)
        else {
          if (header[1] !== source) problems.push(`${path} does not name its source (Source: ${source}), it says "${header[1]}"`)
          if (header[2] !== lang) problems.push(`${path} does not name its language (Language: ${lang}), it says "${header[2]}"`)
          if (header[3].trim() === '') problems.push(`${path} has a header and no body`)
        }
        if (/^---\s*$/m.test(mirror.split('\n').slice(0, 3).join('\n'))) problems.push(`${path} still has frontmatter`)
        if (/\{#[^}]+\}/.test(mirror)) problems.push(`${path} still has a heading attribute`)
        if (/^:::/m.test(mirror)) problems.push(`${path} still has a VitePress container`)
        differs(path, mirror)
        for (const target of new Set(mirrorLinks(mirror))) {
          const reason = mirrorLinkProblem(target, { exists, anchorsOf })
          if (reason) problems.push(`${path} links ${target}, which ${reason}`)
        }
      }
      if (llms !== undefined && !llms.includes(`](${mirrorUrl(lang, slug)})`)) problems.push(`${LLMS_FILE} does not link ${mirrorUrl(lang, slug)}`)
      if (full !== undefined && mirror !== undefined) {
        const at = full.indexOf(mirror.trim())
        if (at === -1) problems.push(`${LLMS_FULL_FILE} does not hold the whole of ${path}`)
        positions.push(at)
      }
    }
  }
  const half = positions.length / 2
  const english = positions.slice(0, half)
  const russian = positions.slice(half)
  if (full !== undefined && positions.length === 2 * PAGE_SLUGS.length && !positions.includes(-1) && Math.max(...english) > Math.min(...russian)) {
    problems.push(`${LLMS_FULL_FILE} does not put every English page before the Russian ones`)
  }
  return problems
}

const APEX_URL = /https?:\/\/antidrain\.me(?![\w-])/

/**
 * The bare `antidrain.me` is a 308 to `www.` (the site's vercel.json). A docs page that links it
 * makes every reader take a redirect and shows an address bar the page never wrote — and the
 * "Before You Start" page tells readers to compare that bar character by character.
 */
export const apexUrlProblems = (files) =>
  files.filter(({ text }) => APEX_URL.test(text)).map(({ path }) => `${path} links https://antidrain.me, which redirects to https://www.antidrain.me`)

function expectFailure(handler, expectedFragment, description) {
  try {
    handler()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)

    if (!message.includes(expectedFragment)) {
      throw new Error(
        `URL contract self-test failed: ${description} reported ${JSON.stringify(message)}`,
      )
    }

    return
  }

  throw new Error(`URL contract self-test failed: ${description} was accepted`)
}

const expectProblem = (problems, expectedFragment, description) =>
  expectFailure(() => {
    throw new Error(problems.join('\n') || 'accepted')
  }, expectedFragment, description)

/** A page's managed head, written the way config.ts writes it, from the same functions. */
const managedHead = ({ kind, lang, slug }, markdown) => {
  const relativePath = kind === 'root' ? 'index.md' : `${lang}/${slug === '' ? 'index' : `${slug}/index`}.md`
  const graph = jsonLdForPage({ relativePath, title: 'Title', description: 'Description', lastUpdated: Date.UTC(2026, 10, 26), markdown })
  const { canonical, alternates } = expectedHeadLinks({ kind, lang, slug })
  return [
    ['link', { rel: 'canonical', href: canonical }],
    ...Object.entries(alternates).map(([hreflang, href]) => ['link', { rel: 'alternate', hreflang, href }]),
    ['meta', { name: 'robots', content: 'index, follow, max-image-preview:large, max-snippet:-1' }],
    ...(kind === 'page' ? [['link', { rel: 'alternate', type: 'text/markdown', href: mirrorUrl(lang, slug) }]] : []),
    ...(graph ? [['script', { type: 'application/ld+json' }, serializeJsonLd(graph)]] : []),
  ]
}

/** A built page's document, with its managed head inside `<head>` and an empty `<body>`. */
const builtPage = (page, markdown) => `<head>\n${managedHead(page, markdown).map(headEntryToHtml).join('\n')}\n</head>\n<body></body>`
const inHead = (html, extra) => html.replace('</head>', `${extra}\n</head>`)
const inBody = (html, extra) => html.replace('</body>', `${extra}\n</body>`)

const FAQ_SOURCE = [
  '---', 'title: FAQ', 'description: Fixture', '---', '', '# FAQ', '',
  '## Is it `safe`? {#safe}', '', 'Yes, **mostly**. See [the rules](/en/safety#keys).', '',
  '::: warning Careful', 'Do not send early.', ':::', '',
  '## What is a fence?', '', '```', '## Not a heading', '```', '',
  '## Next', '', '- [Glossary](/en/glossary)', '',
].join('\n')

const sitemapOf = (entries) =>
  `<urlset>${entries
    .map(({ loc, alternates }) => `<url><loc>${loc}</loc>${alternates.map(({ hreflang, href }) => `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`).join('')}</url>`)
    .join('')}</urlset>`

const sitemapFixture = (pageUrls) =>
  pageUrls.map((url) => {
    const alternates = alternatesFor(sourceOfLoc(url))
    return { loc: `${DOCS_ORIGIN}${url}`, alternates: Object.entries(alternates).map(([hreflang, href]) => ({ hreflang, href })) }
  })

/** The page a fixture address names. */
const pageOfUrl = (url) => {
  if (url === '/') return { kind: 'root' }
  const [, lang, slug = ''] = /^\/(en|ru)\/(?:([a-z0-9-]+)\/)?$/.exec(url)
  return { kind: 'page', lang, slug }
}

/** A page-data chunk as VitePress writes it: the page data as the string literal `JSON.parse` reads. */
const pageDataChunk = (head, quote = '"') => {
  const json = JSON.stringify({ title: 'Title', frontmatter: { title: 'Title', head } })
  const literal =
    quote === '"' ? JSON.stringify(json) : quote === "'" ? `'${json.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'` : `\`${json.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${')}\``
  return `import{_ as t,o as a}from"./chunks/framework.js";const p=JSON.parse(${literal});export{p as __pageData}`
}

/** A source page that exercises what a mirror has to carry: a pinned heading, page, fragment, image and reference links. */
const mirrorFixtureSource = (relativePath) =>
  [
    '---', `title: Title of ${relativePath}`, 'description: Fixture', '---', '', `# Title of ${relativePath}`, '',
    '## Part {#part}', '',
    'Read [the glossary](/en/glossary#part), [this part](#part) and see ![shot](/screenshots/en/shot.webp).', '',
    'Also [ref] and [other][o].', '',
    '[ref]: /en/glossary#part', '[o]: /ru/safety', '',
  ].join('\n')

function runFrontmatterSelfTest() {
  const fail = (message) => {
    throw new Error(`URL contract self-test failed: ${message}`)
  }
  const block = (...lines) => ['---', ...lines, '---', '', '# Body', ''].join('\n')

  // What both parsers agree on is read as VitePress reads it.
  const accepted = block(
    'title: Plain title',
    'description: "Say \\"hi\\" \\\\ now"',
    "other: 'it''s'",
    'note: hello  # a comment',
    'qbool: "true"',
    "qnull: 'null'",
    'qnum: "123"',
    "qhash: '# hash'",
  )
  if (frontmatterField(accepted, 'title') !== 'Plain title') fail('a plain frontmatter scalar was misread')
  if (frontmatterField(accepted, 'description') !== 'Say "hi" \\ now') fail('a double-quoted frontmatter scalar was misread')
  if (frontmatterField(accepted, 'other') !== "it's") fail('a single-quoted frontmatter scalar was misread')
  if (frontmatterField(accepted, 'note') !== 'hello') fail('a frontmatter comment was kept in the value')
  if (frontmatterField(accepted, 'qbool') !== 'true' || frontmatterField(accepted, 'qnull') !== 'null' || frontmatterField(accepted, 'qnum') !== '123' || frontmatterField(accepted, 'qhash') !== '# hash') {
    fail('quoted YAML-keyword/numeric scalars were not accepted as strings')
  }
  if (frontmatterField(accepted, 'missing') !== undefined || frontmatterField('# no frontmatter', 'title') !== undefined) fail('an absent field was not undefined')

  // What it would read differently from VitePress is rejected loudly, never emitted as a literal `>-`.
  for (const [source, fragment, description] of [
    [block('title: >-', '  A folded', '  title'), 'is a > scalar', 'a folded `>-` title'],
    [block('description: >', '  Folded'), 'is a > scalar', 'a folded `>` description'],
    [block('description: |-', '  Literal'), 'is a | scalar', 'a literal `|-` description'],
    [block('title: [a, b]'), 'is a [ scalar', 'a flow sequence'],
    [block('title: &anchor Value'), 'is a & scalar', 'an anchor'],
    [block('title: # just a comment'), 'is a # scalar', 'a comment-only value'],
    [block('title: true'), 'an unquoted YAML non-string scalar', 'an unquoted YAML boolean `true`'],
    [block('title: false'), 'an unquoted YAML non-string scalar', 'an unquoted YAML boolean `false`'],
    [block('title: null'), 'an unquoted YAML non-string scalar', 'an unquoted YAML `null`'],
    [block('title: ~'), 'an unquoted YAML non-string scalar', 'an unquoted YAML `~` null'],
    [block('title: 123'), 'an unquoted YAML non-string scalar', 'an unquoted YAML integer'],
    [block('title: 1.5'), 'an unquoted YAML non-string scalar', 'an unquoted YAML float'],
    [block('title: 0x10'), 'an unquoted YAML non-string scalar', 'an unquoted YAML hex number'],
    [block('title: 0o10'), 'an unquoted YAML non-string scalar', 'an unquoted YAML octal number'],
    [block('title: 0b1010'), 'an unquoted YAML non-string scalar', 'an unquoted YAML binary number'],
    [block('title: 1:20'), 'an unquoted YAML non-string scalar', 'an unquoted YAML sexagesimal integer'],
    [block('title: 1:20.5'), 'an unquoted YAML non-string scalar', 'an unquoted YAML sexagesimal float'],
    [block('title: .inf'), 'an unquoted YAML non-string scalar', 'an unquoted YAML .inf'],
    [block('title: -.inf'), 'an unquoted YAML non-string scalar', 'an unquoted YAML -.inf'],
    [block('title: .nan'), 'an unquoted YAML non-string scalar', 'an unquoted YAML .nan'],
    [block('title: 2026-01-02'), 'an unquoted YAML non-string scalar', 'an unquoted YAML ISO date'],
    [block('title: 2026-01-02T03:04:05Z'), 'an unquoted YAML non-string scalar', 'an unquoted YAML ISO UTC timestamp'],
    [block('title: 2026-01-02T03:04:05 +03:00'), 'an unquoted YAML non-string scalar', 'an unquoted YAML timestamp with spaced offset'],
    [block('title:', '  nested: value'), 'empty, or a block', 'a title with nothing on its line'],
    [block('title: First line', '  second line'), 'continued on the indented line', 'a plain scalar continued on the next line'],
    [block('title: "Two', '  lines"'), 'continued on the indented line', 'a quoted scalar split across lines'],
    [block('title: "Unclosed'), 'does not close on its line', 'a quoted scalar that never closes'],
    [block('title: "A\\nB"'), 'using the escape \\n', 'a double-quoted escape this reader does not know'],
    [block('title: "A" B'), 'followed by text after its closing quote', 'text after a closing quote'],
    [block('title: Why: because'), 'containing ": "', 'a plain scalar that YAML reads as a mapping'],
  ]) {
    expectFailure(() => frontmatterField(source, source.includes('description:') ? 'description' : 'title'), fragment, description)
  }
  expectFailure(
    () => discoveryFiles(() => block('title: >-', '  Folded title', 'description: ok')),
    'is a > scalar',
    'discoveryFiles given a page whose title is a folded scalar',
  )

  // Reference-style definitions (top-level, blockquoted, escaped-label, multiline) and protocol-relative links
  // are absolutised, fences respect blockquote depth & trailing text, and orphan definitions never consume headings.
  const mirror = markdownMirror(
    [
      '---', 'title: T', '---', '', '# T', '',
      'See [ref], [frag], [rel], [bref], [deep], [ml], [bml], [a\\]b], [inline](/en/safety\\)foo), [nested](/en/safety(bar)), [slp](<https://example.com/?q=a\\\\(b>), [slpbare](https://example.com/?q=g\\\\\\(h) and [proto](//docs.antidrain.me/en/glossary).', '',
      '[ref]: /en/glossary',
      '[frag]: #part "Part"',
      '[rel]: ./glossary#drainer',
      '> [bref]: /en/glossary',
      '> > [deep]: #part',
      '[ml]:',
      '  /en/glossary "Multi"',
      '> [bml]:',
      '>   /ru/safety',
      '[a\\]b]: /en/safety',
      '[angleparen]: </en/safety?term=foo(>',
      '[escapedparen]: /en/safety\\(foo',
      '[angleesc]: </en/safety?term=a\\>b>',
      '[mlangleesc]:',
      '  </en/safety?term=c\\>d>',
      '[slashstar]: https://example.com/?q=a\\\\*',
      '[slpref]: <https://example.com/?q=c\\\\(d>',
      '[slpinline]: https://example.com/?q=e\\\\\\(f',
      '> [orphan]:',
      '## Outside?', '',
      '[unbalanced]:',
      '  /en/safety(foo', '',
      '[ext]: https://example.com/x', '',
      '```',
      '```not-a-close',
      '> ```',
      '[code]: /en/glossary',
      '```', '',
      '> ```',
      '> [inquote](/en/glossary)',
      '[afterquote](/en/safety)', '',
    ].join('\n'),
    { title: 'T', canonicalUrl: `${DOCS_ORIGIN}/en/t/`, lang: 'en' },
  )
  for (const expected of [
    '[inline](<https://docs.antidrain.me/en/safety)foo>)',
    '[nested](https://docs.antidrain.me/en/safety(bar))',
    '[slp](<https://example.com/?q=a\\\\(b>)',
    '[slpbare](<https://example.com/?q=g\\\\(h>)',
    '[proto](https://docs.antidrain.me/en/glossary/)',
    '[ref]: https://docs.antidrain.me/en/glossary/\n',
    '[frag]: https://docs.antidrain.me/en/t/#part "Part"',
    '> [bref]: https://docs.antidrain.me/en/glossary/',
    '> > [deep]: https://docs.antidrain.me/en/t/#part',
    '[ml]:\n  https://docs.antidrain.me/en/glossary/ "Multi"',
    '> [bml]:\n>   https://docs.antidrain.me/ru/safety/',
    '[a\\]b]: https://docs.antidrain.me/en/safety/',
    '[angleparen]: <https://docs.antidrain.me/en/safety/?term=foo(>',
    '[escapedparen]: <https://docs.antidrain.me/en/safety(foo>',
    '[angleesc]: <https://docs.antidrain.me/en/safety/?term=a%3Eb>',
    '[mlangleesc]:\n  <https://docs.antidrain.me/en/safety/?term=c%3Ed>',
    '[slashstar]: https://example.com/?q=a\\\\*',
    '[slpref]: <https://example.com/?q=c\\\\(d>',
    '[slpinline]: <https://example.com/?q=e\\\\(f>',
    '> [orphan]:\n## Outside?',
    '[unbalanced]:\n  /en/safety(foo',
    '[ext]: https://example.com/x',
    '```\n```not-a-close\n> ```\n[code]: /en/glossary\n```',
    '> ```\n> [inquote](/en/glossary)\n[afterquote](https://docs.antidrain.me/en/safety/)',
  ]) {
    if (!mirror.includes(expected)) fail(`markdownMirror lost ${JSON.stringify(expected)}: ${JSON.stringify(mirror)}`)
  }
  if (!/^\[rel\]: https:\/\/docs\.antidrain\.me\/\S*#drainer$/m.test(mirror)) fail(`markdownMirror left a relative reference definition: ${JSON.stringify(mirror)}`)
  if (/^(?:>\s*)*\[(?:ref|frag|rel|bref|deep|a\\\]b)\]: (?!https:)/m.test(mirror)) fail(`markdownMirror left a reference definition relative: ${JSON.stringify(mirror)}`)

  // Round-trip check: every link produced by markdownMirror for escaped parens, escaped `>` and `\\*`
  // is extracted identically by mirrorLinks.
  const mirrorTargets = mirrorLinks(mirror)
  for (const expectedTarget of [
    'https://docs.antidrain.me/en/safety)foo',
    'https://docs.antidrain.me/en/safety(bar)',
    'https://docs.antidrain.me/en/safety/?term=a%3Eb',
    'https://docs.antidrain.me/en/safety/?term=c%3Ed',
    'https://example.com/?q=a\\*',
    'https://example.com/?q=a\\(b',
    'https://example.com/?q=c\\(d',
    'https://example.com/?q=e\\(f',
    'https://example.com/?q=g\\(h',
  ]) {
    if (!mirrorTargets.includes(expectedTarget)) {
      fail(`mirrorLinks did not round-trip ${JSON.stringify(expectedTarget)} from mirror: ${JSON.stringify(mirrorTargets)}`)
    }
  }

  // Fences stay open on trailing text or blockquoted closing markers at the wrong depth,
  // and close automatically when leaving an enclosing blockquote.
  const faqWithFences = extractFaqItems(
    [
      '---', 'title: FAQ', '---', '',
      '## Fence test?', '',
      '```', '```not-a-close', '> ```', '## Still inside fence?', '```', '',
      '> ```', '> code inside quote', '## After blockquoted fence?', '', 'Answer outside quote.', '',
    ].join('\n'),
  )
  if (
    faqWithFences.length !== 2 ||
    !faqWithFences[0].answer.includes('## Still inside fence?') ||
    faqWithFences[1].question !== 'After blockquoted fence?' ||
    faqWithFences[1].answer !== 'Answer outside quote.'
  ) {
    fail(`extractFaqItems misread fence quote boundaries: ${JSON.stringify(faqWithFences)}`)
  }
}

function runDiscoverySelfTest() {
  const fail = (message) => {
    throw new Error(`URL contract self-test failed: ${message}`)
  }

  // The serializer: the five characters that can end a <script>, open a comment or break a line are
  // escapes, and they read back as the same text.
  const hostile = 'a</script><!--&b\u2028c\u2029d "q" Привет'
  const serialized = serializeJsonLd({ name: hostile })
  for (const character of ['<', '>', '&', '\u2028', '\u2029']) {
    if (serialized.includes(character)) fail(`serializeJsonLd left ${JSON.stringify(character)} in ${serialized}`)
  }
  for (const escape of ['\\u003c', '\\u003e', '\\u0026', '\\u2028', '\\u2029']) {
    if (!serialized.includes(escape)) fail(`serializeJsonLd did not write ${escape}`)
  }
  if (JSON.parse(serialized).name !== hostile) fail('serializeJsonLd changed the text it escaped')
  if (!serialized.includes('Привет')) fail('serializeJsonLd escaped Cyrillic, which gzip handles better raw')
  expectFailure(() => serializeJsonLd([]), 'must be a plain object', 'an array passed as a JSON-LD document')

  // The alternates: the same three, named per page, in the canonical (trailing-slash) form.
  const faq = alternatesFor('en/faq/index.md')
  if (JSON.stringify(faq) !== JSON.stringify(alternatesFor('ru/faq.md')) || faq['x-default'] !== `${DOCS_ORIGIN}/en/faq/` || faq.ru !== `${DOCS_ORIGIN}/ru/faq/`) {
    fail(`alternatesFor gave ${JSON.stringify(faq)} for the FAQ`)
  }
  for (const home of ['index.md', 'en/index.md', 'ru/index.md']) {
    const set = alternatesFor(home)
    if (set['x-default'] !== `${DOCS_ORIGIN}/` || set.en !== `${DOCS_ORIGIN}/en/` || set.ru !== `${DOCS_ORIGIN}/ru/`) fail(`alternatesFor gave ${JSON.stringify(set)} for ${home}`)
  }
  if (alternatesFor('404.md') !== null || alternatesFor('en/nonsense.md') !== null) fail('alternatesFor answered for a path that is not a page')

  // The FAQ: question marks decide, anchors and markup are gone, the Next list is not a question,
  // and a heading inside a code fence is code.
  const items = extractFaqItems(FAQ_SOURCE)
  if (items.length !== 2 || items[0].question !== 'Is it safe?' || !items[0].answer.startsWith('Yes, mostly. See the rules.')) {
    fail(`extractFaqItems read ${JSON.stringify(items)}`)
  }
  if (!items[0].answer.includes('Careful.') || items[1].answer !== '## Not a heading' || items.some(({ answer }) => /Glossary/.test(answer))) {
    fail(`extractFaqItems kept the wrong text: ${JSON.stringify(items)}`)
  }

  // The mirror: header, no frontmatter, no attributes, containers as quotes, links absolute.
  const mirror = markdownMirror(
    ['---', 'title: T', '---', '', '# T {#t}', '', '## Part {#part}', '', '::: danger Stop', '', 'Read [this](/en/safety#keys), [that](#part) and `[code](/x)`.', '', ':::', ''].join('\n'),
    { title: 'T', canonicalUrl: `${DOCS_ORIGIN}/en/t/`, lang: 'en' },
  )
  for (const expected of ['# T\n\nSource: https://docs.antidrain.me/en/t/', '## Part\n', '> **Stop**', '[this](https://docs.antidrain.me/en/safety/#keys)', '[that](https://docs.antidrain.me/en/t/#part)', '`[code](/x)`']) {
    if (!mirror.includes(expected)) fail(`markdownMirror lost ${JSON.stringify(expected)}: ${JSON.stringify(mirror)}`)
  }
  if (/\{#|:::|^---$/m.test(mirror) || (mirror.match(/^# /gm) ?? []).length !== 1) fail(`markdownMirror kept source markup: ${JSON.stringify(mirror)}`)

  runFrontmatterSelfTest()

  // The graphs: which node types each kind of page owes, and that nothing is built for the 404.
  if (jsonLdForPage({ relativePath: '404.md', title: 'x' }) !== null) fail('jsonLdForPage built a graph for the 404')
  const typesOf = (relativePath, markdown) => jsonLdForPage({ relativePath, title: 'T', markdown })['@graph'].map((node) => node['@type'])
  if (typesOf('index.md').join() !== 'WebSite') fail('the root picker is not just a WebSite')
  if (typesOf('ru/index.md').join() !== 'WebSite,TechArticle') fail('a locale index is not a WebSite and a TechArticle')
  if (typesOf('ru/safety/index.md').join() !== 'TechArticle,BreadcrumbList') fail('a content page is not a TechArticle and a BreadcrumbList')
  if (typesOf('en/faq/index.md', FAQ_SOURCE).join() !== 'TechArticle,BreadcrumbList,FAQPage') fail('the FAQ is not a TechArticle, a BreadcrumbList and a FAQPage')
  if (!jsonLdForPage({ relativePath: 'en/faq.md', title: 'FAQ', lastUpdated: Date.UTC(2026, 0, 2), markdown: FAQ_SOURCE })['@graph'][0].dateModified.startsWith('2026-01-02')) fail('dateModified is not the last-updated time')

  // The sitemap, against the pages' own heads.
  const pageUrls = ['/', '/en/', '/ru/', '/en/faq/', '/ru/faq/', '/en/safety/', '/ru/safety/']
  const clean = sitemapFixture(pageUrls)
  const cleanXml = sitemapOf(clean)
  const faqItems = extractFaqItems(FAQ_SOURCE)
  const builtFiles = new Map(
    pageUrls.map((url) => {
      const page = pageOfUrl(url)
      return [htmlOfLoc(`${DOCS_ORIGIN}${url}`), builtPage(page, page.slug === 'faq' ? FAQ_SOURCE : undefined)]
    }),
  )
  const accepted = [...sitemapProblems(cleanXml, pageUrls), ...sitemapHeadProblems(cleanXml, (file) => builtFiles.get(file))]
  if (accepted.length) fail(`a correct sitemap was judged ${JSON.stringify(accepted)}`)
  const withEdit = (edit) => sitemapOf(clean.map((entry, index) => edit(entry, index)))
  expectProblem(sitemapProblems(withEdit((entry) => (entry.loc.endsWith('/en/') ? { ...entry, alternates: [...entry.alternates, { hreflang: 'en', href: `${DOCS_ORIGIN}/` }] } : entry)), pageUrls), `${DOCS_ORIGIN}/en/ declares hreflang="en" 2 times`, 'the English home declaring English twice')
  expectProblem(sitemapProblems(withEdit((entry) => ({ ...entry, alternates: entry.alternates.filter(({ hreflang }) => hreflang !== 'x-default') })), pageUrls), 'declares hreflang="x-default" 0 times', 'a page with no x-default')
  expectProblem(sitemapProblems(withEdit((entry) => ({ ...entry, alternates: entry.alternates.map((alt) => (alt.hreflang === 'ru' ? { ...alt, href: `${DOCS_ORIGIN}/ru/missing/` } : alt)) })), pageUrls), 'which is not in sitemap.xml', 'an alternate pointing at a page the sitemap does not list')
  expectProblem(sitemapProblems(cleanXml, [...pageUrls, '/en/glossary/']), `sitemap.xml does not list ${DOCS_ORIGIN}/en/glossary/`, 'a page missing from the sitemap')
  expectProblem(
    sitemapProblems(withEdit((entry) => (entry.loc === `${DOCS_ORIGIN}/en/faq/` ? { ...entry, alternates: entry.alternates.map((alt) => (alt.hreflang === 'ru' ? { ...alt, href: `${DOCS_ORIGIN}/ru/safety/` } : alt)) } : entry)), pageUrls),
    `${DOCS_ORIGIN}/en/faq/ points hreflang="ru" at ${DOCS_ORIGIN}/ru/safety/ in sitemap.xml, expected ${DOCS_ORIGIN}/ru/faq/`,
    'the English FAQ whose Russian alternate is Russian Safety, a page the sitemap does list',
  )
  const faqFile = htmlOfLoc(`${DOCS_ORIGIN}/en/faq/`)
  const builtWith = (edit) => (file) => (file === faqFile ? edit(builtFiles.get(file)) : builtFiles.get(file))
  const withoutHreflang = (html) => html.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?/g, '')
  const withSafetyCanonical = (html) => html.replace(`<link rel="canonical" href="${DOCS_ORIGIN}/en/faq/">`, `<link rel="canonical" href="${DOCS_ORIGIN}/en/safety/">`)
  const moveLinksToBody = (html) => {
    const moved = []
    const stripped = html.replace(/<link rel="(?:canonical|alternate)"[^>]*hreflang=[^>]*>\n?|<link rel="canonical"[^>]*>\n?/g, (match) => {
      moved.push(match.trim())
      return ''
    })
    return inBody(stripped, moved.join('\n'))
  }
  const moveHreflangOnlyToBody = (html) => {
    const moved = []
    const stripped = html.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">\n?/g, (match) => {
      moved.push(match.trim())
      return ''
    })
    return inBody(stripped, moved.join('\n'))
  }
  const moveHreflangOnlyToBodyOmittedHeadClose = (html) => moveHreflangOnlyToBody(html).replace('</head>', '')
  const commentOutHeadBeforeEmptyHead = (html) => {
    const originalHead = /<head>[\s\S]*?<\/head>/.exec(html)[0]
    return `<!-- ${originalHead} -->\n<head></head>\n<body></body>`
  }
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(withoutHreflang)), `sitemap.xml says hreflang="ru" is ${DOCS_ORIGIN}/ru/faq/ but ${faqFile}'s head says missing`, 'an FAQ head with its hreflang links stripped')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(withSafetyCanonical)), `${faqFile} says its canonical URL is ${DOCS_ORIGIN}/en/safety/`, 'an FAQ head whose canonical is the Safety page')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(() => undefined)), `${faqFile} was not generated`, 'an FAQ page that was not built')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith((html) => html.replace(`hreflang="ru" href="${DOCS_ORIGIN}/ru/faq/"`, `hreflang="ru" href="${DOCS_ORIGIN}/ru/safety/"`))), `head says ${DOCS_ORIGIN}/ru/safety/`, 'an FAQ head whose Russian alternate is Russian Safety')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(moveLinksToBody)), `${faqFile} says its canonical URL is nothing`, 'an FAQ whose canonical and hreflang links were moved from <head> to <body>')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(moveHreflangOnlyToBody)), `sitemap.xml says hreflang="ru" is ${DOCS_ORIGIN}/ru/faq/ but ${faqFile}'s head says missing`, 'an FAQ whose hreflang links alone were moved from <head> to <body>')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(moveHreflangOnlyToBodyOmittedHeadClose)), `sitemap.xml says hreflang="ru" is ${DOCS_ORIGIN}/ru/faq/ but ${faqFile}'s head says missing`, 'an FAQ whose hreflang links alone were moved into <body> with </head> omitted')
  expectProblem(sitemapHeadProblems(cleanXml, builtWith(commentOutHeadBeforeEmptyHead)), `${faqFile} says its canonical URL is nothing`, 'an FAQ whose real <head> was empty behind a commented <head>')

  // A page's head.
  const root = { kind: 'root' }
  const home = { kind: 'page', lang: 'ru', slug: '' }
  const article = { kind: 'page', lang: 'en', slug: 'safety' }
  const faqPage = { kind: 'page', lang: 'en', slug: 'faq' }
  for (const [page, markdown] of [[root], [home], [article], [faqPage, FAQ_SOURCE]]) {
    const judged = pageDiscoveryProblems(page, builtPage(page, markdown), { faqItems: markdown ? faqItems : undefined })
    if (judged.length) fail(`a correct ${JSON.stringify(page)} was judged ${JSON.stringify(judged)}`)
  }
  const notFound = { kind: 'notFound' }
  if (pageDiscoveryProblems(notFound, '<head><meta name="robots" content="noindex, nofollow"></head><body></body>').length) fail('a correct 404 was rejected')
  const faqHtml = builtPage(faqPage, FAQ_SOURCE)
  const articleHtml = builtPage(article)
  const rootHtml = builtPage(root)
  if (pageDiscoveryProblems(article, articleHtml.replace('<head>\n', '<head>\n<title>HTML: <body> and friends</title>\n')).length) {
    fail('a <title> containing literal "<body>" broke <head> scanning')
  }
  const ldOf = (html) => /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[0]
  const retype = (html, edit) => html.replace(ldOf(html), `<script type="application/ld+json">${JSON.stringify(edit(JSON.parse(/>([\s\S]*)</.exec(ldOf(html))[1])))}</script>`)
  const editNode = (type, edit) => (doc) => ({ ...doc, '@graph': doc['@graph'].map((node) => (node['@type'] === type ? edit(node) : node)) })
  const without = (field) => (node) => Object.fromEntries(Object.entries(node).filter(([name]) => name !== field))
  const moveTagToBody = (html, pattern) => {
    const match = pattern.exec(html)
    return inBody(html.replace(pattern, ''), match[0].trim())
  }
  for (const [page, html, fragment, description, options] of [
    [article, inHead(articleHtml, ldOf(faqHtml)), 'carries a FAQPage', 'a FAQPage on a page that is not the FAQ'],
    [faqPage, retype(faqHtml, (doc) => ({ ...doc, '@graph': doc['@graph'].filter((node) => node['@type'] !== 'FAQPage') })), 'has no FAQPage', 'an FAQ that lost its FAQPage'],
    [notFound, `<head><meta name="robots" content="noindex, nofollow">${ldOf(articleHtml)}</head><body></body>`, 'carries JSON-LD', 'structured data on the 404'],
    [notFound, '<head><meta name="robots" content="noindex, nofollow"><script id="extra" type="application/ld+json">{}</script></head><body></body>', 'carries JSON-LD', 'JSON-LD with extra attributes on the 404'],
    [notFound, `<head><meta name="robots" content="noindex, nofollow"></head><body><script data-note="a > b" type='application/ld+json'>{}</script></body>`, 'carries JSON-LD', 'single-quoted JSON-LD with `>` in attribute in <body> on the 404'],
    [notFound, '<head><meta name="robots" content="noindex, nofollow"></head><body><div data-example="<script>">x</div><script type="application/ld+json">{}</script></body>', 'carries JSON-LD', 'JSON-LD in <body> after an attribute containing `<script>` on the 404'],
    [notFound, '<head><meta name="robots" content="noindex, nofollow"></head><body><doc-card_v2 data-example="<script>">x</doc-card_v2><script type="application/ld+json">{}</script></body>', 'carries JSON-LD', 'JSON-LD in <body> after a custom element with underscore and `<script>` in attribute on the 404'],
    [notFound, '<head><meta name="robots" content="noindex, nofollow"></head><body><script\u1680-card>x</script\u1680-card><script type="application/ld+json">{}</script></body>', 'carries JSON-LD', 'JSON-LD in <body> after a tag containing U+1680 (non-HTML whitespace) in its name on the 404'],
    [faqPage, inHead(faqHtml, '<script id="extra" type="application/ld+json">{}</script>'), 'carries 2 JSON-LD scripts, not one', 'a second JSON-LD script with an id attribute on the FAQ', { faqItems }],
    [faqPage, inBody(faqHtml, '<div data-example="<script>">x</div><script id="extra" type="application/ld+json">{}</script>'), 'carries 2 JSON-LD scripts, not one', 'a second JSON-LD script in <body> after an attribute containing `<script>` on the FAQ', { faqItems }],
    [faqPage, inBody(faqHtml, '<doc-card_v2 data-example="<script>">x</doc-card_v2><script id="extra" type="application/ld+json">{}</script>'), 'carries 2 JSON-LD scripts, not one', 'a second JSON-LD script in <body> after a custom element with underscore and `<script>` in attribute on the FAQ', { faqItems }],
    [notFound, builtPage(article), 'not "noindex, nofollow"', 'an indexable 404'],
    [article, articleHtml.replace(/<link rel="alternate" type="text\/markdown"[^>]*>/, ''), 'has no <link rel="alternate" type="text/markdown"', 'a page without its mirror link'],
    [article, moveTagToBody(articleHtml, /<link rel="alternate" type="text\/markdown"[^>]*>\n?/), 'has no <link rel="alternate" type="text/markdown"', 'a mirror link moved out of <head> into <body>'],
    [article, moveTagToBody(articleHtml, /<meta name="robots"[^>]*>\n?/), 'has no robots meta', 'a robots meta moved out of <head> into <body>'],
    [article, commentOutHeadBeforeEmptyHead(articleHtml), 'has no robots meta', 'a Safety page whose discovery tags sit inside a commented <head> before an empty <head>'],
    [faqPage, moveLinksToBody(faqHtml), 'has 0 <link rel="canonical">', 'canonical and hreflang links moved out of <head> into <body>', { faqItems }],
    [faqPage, moveHreflangOnlyToBody(faqHtml), 'head declares hreflang="ru" 0 times', 'only hreflang links moved out of <head> into <body>', { faqItems }],
    [faqPage, moveHreflangOnlyToBodyOmittedHeadClose(faqHtml), 'head declares hreflang="ru" 0 times', 'only hreflang links moved into <body> with </head> omitted', { faqItems }],
    [article, articleHtml.replace(/<script type="application\/ld\+json">[\s\S]*<\/script>/, '<script type="application/ld+json">{oops</script>'), 'does not parse', 'JSON-LD that is not JSON'],
    [article, retype(articleHtml, editNode('TechArticle', (node) => ({ ...node, publisher: { '@id': 'https://antidrain.me/#organization' } }))), `publisher is not ${ORGANIZATION_ID}`, 'an organization id spelled with the apex host'],
    [article, retype(articleHtml, editNode('TechArticle', (node) => ({ ...node, about: { '@id': 'https://www.antidrain.me/#site' } }))), `not about ${APP_ID}`, 'an article about some other id'],
    [article, retype(articleHtml, editNode('TechArticle', (node) => ({ ...node, isPartOf: { '@id': 'https://docs.antidrain.me/#site' } }))), `not part of ${WEBSITE_ID}`, 'an article that is part of some other site'],
    [article, retype(articleHtml, editNode('TechArticle', without('headline'))), 'the TechArticle has no headline', 'an article with no headline'],
    [article, retype(articleHtml, editNode('TechArticle', without('description'))), 'the TechArticle has no description', 'an article with no description'],
    [article, retype(articleHtml, editNode('TechArticle', (node) => ({ ...node, inLanguage: 'ru' }))), 'inLanguage is "ru", not en', 'an English article declared Russian'],
    [article, retype(articleHtml, (doc) => ({ ...doc, '@graph': [...doc['@graph'], doc['@graph'][0]] })), 'carries 2 TechArticle nodes', 'two articles in one graph'],
    [article, retype(articleHtml, editNode('BreadcrumbList', (node) => ({ ...node, itemListElement: [] }))), 'the BreadcrumbList has no items', 'an empty breadcrumb'],
    [article, retype(articleHtml, editNode('BreadcrumbList', (node) => ({ ...node, itemListElement: node.itemListElement.map((item, index) => ({ ...item, position: 2 - index })) }))), 'item 1 has position 2, not 1', 'breadcrumb positions out of order'],
    [article, retype(articleHtml, editNode('BreadcrumbList', (node) => ({ ...node, itemListElement: node.itemListElement.map((item) => ({ ...item, item: `${DOCS_ORIGIN}/en/faq/` })) }))), `item 2 points at "${DOCS_ORIGIN}/en/faq/", not ${DOCS_ORIGIN}/en/safety/`, 'a breadcrumb that ends at another page'],
    [article, retype(articleHtml, editNode('BreadcrumbList', (node) => ({ ...node, itemListElement: node.itemListElement.map((item) => ({ ...item, name: '' })) }))), 'item 1 has no name', 'a breadcrumb item with no name'],
    [faqPage, retype(faqHtml, editNode('FAQPage', (node) => ({ ...node, mainEntity: [{}] }))), "the FAQPage's question 1 has no name", 'an FAQPage whose mainEntity is [{}]', { faqItems }],
    [faqPage, retype(faqHtml, editNode('FAQPage', (node) => ({ ...node, mainEntity: [{}] }))), "the FAQPage's question 1 has no acceptedAnswer text", 'an FAQPage question with no answer', { faqItems }],
    [faqPage, retype(faqHtml, editNode('FAQPage', (node) => ({ ...node, mainEntity: node.mainEntity.slice(1) }))), 'the FAQPage has 1 questions, the FAQ source has 2', 'an FAQPage that lost a question', { faqItems }],
    [faqPage, retype(faqHtml, editNode('FAQPage', (node) => ({ ...node, mainEntity: node.mainEntity.map((question) => ({ ...question, acceptedAnswer: { '@type': 'Answer', text: 'Elsewhere' } })) }))), 'is not the source\'s answer to "Is it safe?"', 'an FAQPage answering something else', { faqItems }],
    [root, retype(rootHtml, editNode('WebSite', (node) => ({ ...node, '@id': 'https://docs.antidrain.me/#site' }))), `the WebSite's @id is https://docs.antidrain.me/#site, not ${WEBSITE_ID}`, 'a WebSite with a different id'],
    [article, articleHtml.replace('index, follow', 'noindex, nofollow'), 'is indexable but says robots', 'a content page marked noindex'],
    [article, inHead(articleHtml, '<meta name="robots" content="index, follow">'), 'has 2 robots metas', 'two robots metas'],
    [root, inHead(rootHtml, `<link rel="alternate" type="text/markdown" href="${mirrorUrl('en', '')}">`), 'the picker has none', 'a mirror link on the root picker'],
    [faqPage, withoutHreflang(faqHtml), 'head declares hreflang="ru" 0 times', 'an FAQ head with its hreflang links stripped', { faqItems }],
    [faqPage, withSafetyCanonical(faqHtml), `says its canonical URL is ${DOCS_ORIGIN}/en/safety/, not ${DOCS_ORIGIN}/en/faq/`, 'an FAQ head whose canonical is Safety\'s URL', { faqItems }],
    [faqPage, faqHtml.replace(/<link rel="canonical"[^>]*>\n?/, ''), 'has 0 <link rel="canonical">', 'an FAQ head with no canonical', { faqItems }],
  ]) {
    expectProblem(pageDiscoveryProblems(page, html, options), fragment, description)
  }

  // Route-managed head data: what the client router swaps on a navigation.
  const entries = pageUrls.map((url) => {
    const page = pageOfUrl(url)
    return { page, label: url, head: managedHead(page, page.slug === 'faq' ? FAQ_SOURCE : undefined) }
  })
  const faqItemsOf = (page) => (page.kind === 'page' && page.slug === 'faq' ? faqItems : undefined)
  // The three literal forms the bundler writes, one after another, so a reader of only one form fails here.
  const pageDataFor = (edit) => entries.map(({ page, label, head }, index) => ({ page, label, chunk: pageDataChunk(edit(label, head), ['"', "'", '`'][index % 3]) }))
  const managedAccepted = pageDataHeadProblems(pageDataFor((label, head) => head), { faqItemsOf })
  if (managedAccepted.length) fail(`correct page data was judged ${JSON.stringify(managedAccepted)}`)
  const isDiscovery = ([tag, attributes]) => (tag === 'meta' && attributes.name === 'robots') || (tag === 'script' && attributes.type === 'application/ld+json') || (tag === 'link' && attributes.type === 'text/markdown')
  const headOf = (url) => entries.find(({ label }) => label === url).head
  for (const [edit, fragment, description] of [
    [(label, head) => (label === '/en/faq/' ? head.filter((entry) => !isDiscovery(entry)) : head), 'page data: /en/faq/ has no robots meta', 'an FAQ whose page data lost its robots, JSON-LD and mirror link'],
    [(label, head) => (label === '/ru/safety/' ? head.filter(([tag]) => tag !== 'script') : head), 'page data: /ru/safety/ has no JSON-LD', 'a Safety page whose page data lost its JSON-LD'],
    [(label, head) => (label === '/en/faq/' ? head.filter(([tag, attributes]) => attributes.type !== 'text/markdown') : head), 'page data: /en/faq/ has no <link rel="alternate" type="text/markdown"', 'an FAQ whose page data lost its mirror link'],
    [(label, head) => (label === '/en/faq/' ? headOf('/en/safety/') : head), 'navigating /en/faq/ → /en/safety/ does not change the managed JSON-LD', 'an FAQ that carries the Safety page\'s managed head'],
    [(label, head) => (label === '/' ? headOf('/en/faq/') : head), 'navigating / → /en/faq/ does not change the managed Markdown mirror link', 'a root picker that carries the FAQ\'s managed head'],
    [(label, head) => (label === '/ru/faq/' ? headOf('/ru/safety/') : head), 'navigating /ru/faq/ → /ru/safety/ does not change the managed JSON-LD', 'a Russian FAQ that carries Russian Safety\'s managed head'],
  ]) {
    expectProblem(pageDataHeadProblems(pageDataFor(edit), { faqItemsOf }), fragment, description)
  }
  expectProblem(pageDataHeadProblems([{ page: article, label: '/en/safety/', chunk: 'const p = 1' }]), 'has no JSON.parse page data', 'a chunk with no page data')
  expectProblem(pageDataHeadProblems([{ page: article, label: '/en/safety/', chunk: undefined }]), 'was not generated', 'a missing page-data chunk')
  expectProblem(pageDataHeadProblems(pageDataFor((label, head) => (label === '/en/faq/' ? [] : head)), { faqItemsOf }), 'page data: /en/faq/ has no robots meta', 'an FAQ with an empty managed head')
  expectProblem(pageDataHeadProblems([{ page: article, label: '/en/safety/', chunk: 'const p=JSON.parse("{oops")' }]), 'has page data that does not parse', 'page data that is not JSON')

  // The generated files, held to what their sources render to.
  const expected = discoveryFiles(mirrorFixtureSource)
  const files = new Map(Object.entries(expected))
  const context = { expected, exists: (path) => path === 'screenshots/en/shot.webp', anchorsOf: () => new Set(['part']) }
  const filesProblemsWith = (edit) => {
    const copy = new Map(files)
    edit(copy)
    return generatedFileProblems((path) => copy.get(path), context)
  }
  const problemsOfFiles = generatedFileProblems((path) => files.get(path), context)
  if (problemsOfFiles.length) fail(`a complete set of generated files was judged ${JSON.stringify(problemsOfFiles)}`)
  const lastSlug = PAGE_SLUGS.at(-1)
  const mirrors = ['en', 'ru'].flatMap((lang) => PAGE_SLUGS.map((slug) => files.get(mirrorPath(lang, slug))))
  const withMirror = (lang, slug, edit) => (copy) => copy.set(mirrorPath(lang, slug), edit(files.get(mirrorPath(lang, slug))))
  const header = (mirror) => mirror.slice(0, mirror.indexOf('\n\n', mirror.indexOf('Language:')) + 2)
  for (const [edit, fragment, description] of [
    [(copy) => copy.delete(mirrorPath('ru', 'faq')), 'ru/faq.md was not generated', 'a missing mirror'],
    [(copy) => copy.set(LLMS_FILE, '  \n'), 'llms.txt is empty', 'an empty llms.txt'],
    [(copy) => copy.set(LLMS_FULL_FILE, files.get(LLMS_FULL_FILE).replace(files.get(mirrorPath('en', 'faq')).trim(), '')), 'llms-full.txt does not hold the whole of en/faq.md', 'an llms-full.txt that lost a page'],
    [(copy) => copy.set(LLMS_FULL_FILE, files.get(LLMS_FULL_FILE).replace(/(Source: \S+\/en\/faq\/\nLanguage: en\n\n)[\s\S]*?(\n\n---\n\n)/, '$1$2')), 'llms-full.txt does not hold the whole of en/faq.md', 'an llms-full.txt that kept a page\'s Source line and lost its body'],
    [(copy) => copy.set(LLMS_FULL_FILE, files.get(LLMS_FULL_FILE).slice(0, -80)), `llms-full.txt does not hold the whole of ru/${lastSlug}.md`, 'a truncated llms-full.txt'],
    [(copy) => copy.set(LLMS_FULL_FILE, files.get(LLMS_FULL_FILE).slice(0, -80)), 'llms-full.txt is truncated', 'a truncated llms-full.txt, by its length'],
    [withMirror('en', 'faq', (mirror) => mirror.slice(0, mirror.indexOf('Language:')).trimEnd()), 'en/faq.md does not carry the title, Source and Language lines', 'a mirror cut to a title and a Source line'],
    [withMirror('en', 'faq', header), 'en/faq.md has a header and no body', 'a mirror that is only its header'],
    [withMirror('ru', 'faq', (mirror) => mirror.slice(0, -40)), 'ru/faq.md is truncated', 'a mirror cut short in its body'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[broken](./glossary)\n`), `en/faq.md links ./glossary, which is a relative link`, 'a mirror with a broken relative link'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[broken]: ./glossary#drainer\n`), 'en/faq.md links ./glossary#drainer, which is a relative link', 'a mirror whose reference definition is relative'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[a\\]b]: /en/nonexistent\n`), 'en/faq.md links /en/nonexistent, which is a relative link', 'a mirror whose escaped-bracket reference definition is relative'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n> [broken]: /en/nonexistent\n`), 'en/faq.md links /en/nonexistent, which is a relative link', 'a mirror whose blockquoted reference definition is relative'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[broken]:\n  /en/nonexistent\n`), 'en/faq.md links /en/nonexistent, which is a relative link', 'a mirror whose multiline reference definition is relative'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n> [broken]:\n>   ${DOCS_ORIGIN}/en/nonexistent/\n`), `en/faq.md links ${DOCS_ORIGIN}/en/nonexistent/, which points at a file the build did not write`, 'a mirror whose blockquoted multiline reference definition points at a missing page'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[proto](//docs.antidrain.me/en/nonexistent/)\n`), 'which is a protocol-relative link, not an absolute URL', 'a mirror with a protocol-relative link'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[index](${DOCS_ORIGIN}/en/safety/index.html#missing)\n`), 'uses /index.html and names #missing, which /en/safety/ does not have', 'a mirror linking /index.html with a missing fragment'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[index](${DOCS_ORIGIN}/en/safety/index.html)\n`), "uses /index.html instead of the page's canonical directory URL /en/safety/", 'a mirror linking /index.html instead of the canonical directory URL'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[legacy](${DOCS_ORIGIN}/en/safety.html)\n`), "is a legacy .html redirect stub, not the page's canonical directory URL", 'a mirror linking a legacy .html redirect stub'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[asset](${DOCS_ORIGIN}/screenshots/en/shot.webp#part)\n`), 'names a fragment on a non-page file', 'a mirror linking an existing asset file with a fragment'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n> \`\`\`\n> [inquote](/ignored)\n[escaped](./relative)\n`), 'en/faq.md links ./relative, which is a relative link', 'a mirror with a relative link after exiting a blockquoted code fence'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[gone](${DOCS_ORIGIN}/en/nonexistent/)\n`), `en/faq.md links ${DOCS_ORIGIN}/en/nonexistent/, which points at a file the build did not write`, 'a mirror linking a page that does not exist'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[gone](${DOCS_ORIGIN}/en/glossary/#nope)\n`), 'which names #nope, which /en/glossary/ does not have', 'a mirror linking a fragment the page does not have'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n[slashless](${DOCS_ORIGIN}/en/glossary)\n`), 'which is a page address without its trailing slash', 'a mirror linking a page address that redirects'],
    [withMirror('en', 'faq', (mirror) => mirror.replace('Language: en', 'Language: ru')), 'en/faq.md does not name its language (Language: en)', 'a mirror with the wrong Language line'],
    [withMirror('en', 'faq', (mirror) => mirror.replace(`Source: ${canonicalUrl('en', 'faq')}`, `Source: ${canonicalUrl('en', 'safety')}`)), `en/faq.md does not name its source (Source: ${canonicalUrl('en', 'faq')})`, 'a mirror naming another page as its source'],
    [(copy) => copy.set(mirrorPath('en', 'faq'), `---\ntitle: x\n---\n# x\nSource: ${canonicalUrl('en', 'faq')}`), 'en/faq.md does not start with a title', 'a mirror that still has frontmatter'],
    [withMirror('en', 'faq', (mirror) => `${mirror}\n::: tip Hi\n`), 'en/faq.md still has a VitePress container', 'a mirror that kept a container'],
    [(copy) => copy.set(LLMS_FULL_FILE, [...mirrors].reverse().join('\n\n---\n\n')), 'does not put every English page before the Russian ones', 'Russian before English'],
  ]) {
    expectProblem(filesProblemsWith(edit), fragment, description)
  }
  // A link that is fine in a mirror is not flagged: inline, image, reference, escaped-label, blockquoted & multiline;
  // fences honor blockquote boundaries, and orphan definitions never swallow headings.
  if (
    mirrorLinks(
      '[a](/x) ![b](<https://e.x/y z>) [p](/p\\)q) [n](/n(m)) `[c](/no)`\n```\n```not-a-close\n> ```\n[d](/no)\n```\n> ```\n> [in](/no)\n[out](/j)\n[e]: <./f>\n> [g]: /h\n[m]:\n  /i\n[a\\]b]: /k\n[ap]: <https://docs.antidrain.me/en/safety/?term=foo(>\n[ep]: <https://docs.antidrain.me/en/safety(foo>\n[ae]: </en/safety?term=a\\>b>\n[mae]:\n  </en/safety?term=c\\>d>\n[ss]: https://example.com/?q=a\\\\*\n> [orphan]:\n## Outside?\n[unbalanced]:\n  /en/safety(foo',
    ).join() !==
    '/x,https://e.x/y z,/p)q,/n(m),/j,./f,/h,/i,/k,https://docs.antidrain.me/en/safety/?term=foo(,https://docs.antidrain.me/en/safety(foo,/en/safety?term=a>b,/en/safety?term=c>d,https://example.com/?q=a\\*'
  ) {
    fail('mirrorLinks read the wrong targets')
  }

  expectFailure(() => {
    throw new Error(apexUrlProblems([{ path: 'en/prepare/index.html', text: 'Open https://antidrain.me/workspace now' }]).join('\n') || 'accepted')
  }, 'en/prepare/index.html links https://antidrain.me', 'a link to the bare host')
  const tolerated = apexUrlProblems([{ path: 'a', text: 'https://www.antidrain.me/workspace https://docs.antidrain.me/en/ https://antidrain.mefoo' }])
  if (tolerated.length) fail(`the www and docs hosts were judged ${JSON.stringify(tolerated)}`)
}

function runSelfTest() {
  const locales = ['ru', 'en']
  const pages = ['alpha', 'beta']
  const complete = new Set(expectedUrls(locales, pages).map(([, file]) => file))
  const entriesIn = (lang) => [`alpha.html`, `beta.html`, 'index.html', `${lang}-note.txt`]

  const proved = assertUrlContract({
    locales,
    pages,
    fileExists: (file) => complete.has(file),
    entriesIn,
  })
  // 1 root + per locale (1 index + 2 pages x 2 forms) = 1 + 2 * 5.
  if (proved !== 11) {
    throw new Error(`URL contract self-test failed: expected 11 URLs, counted ${proved}`)
  }

  expectFailure(
    () =>
      assertUrlContract({
        locales,
        pages,
        fileExists: (file) => complete.has(file) && file !== 'ru/beta/index.html',
        entriesIn,
      }),
    '/ru/beta/  (expected ru/beta/index.html)',
    'a page that stopped being generated',
  )

  expectFailure(
    () =>
      assertUrlContract({
        locales,
        pages,
        fileExists: (file) => complete.has(file) && file !== 'index.html',
        entriesIn,
      }),
    '/  (expected index.html)',
    'the root language picker going missing',
  )

  expectFailure(
    () =>
      assertUrlContract({
        locales,
        pages,
        fileExists: (file) => complete.has(file),
        entriesIn: (lang) => [...entriesIn(lang), 'gamma.html'],
      }),
    'Unexpected stub file(s): ru/gamma.html, en/gamma.html',
    'a stub with no page behind it',
  )

  // The page list is imported, not restated. A self-test that passed against an
  // empty list would prove nothing about the real run.
  if (CONTENT_PAGE_SLUGS.length === 0 || LOCALES.length !== 2) {
    throw new Error('URL contract self-test failed: pages.ts produced no pages to check')
  }

  runDiscoverySelfTest()

  console.log('URL contract self-test passed')
}

const readIfExists = (file) => (existsSync(join(DIST, file)) ? readFileSync(join(DIST, file), 'utf8') : undefined)

/** Every text file in dist a link could hide in — pages, mirrors, the llms pair, the sitemap and the page-data chunks. */
const builtTextFiles = () =>
  readdirSync(DIST, { recursive: true })
    .filter((path) => /\.(?:html|md|txt|xml|js)$/.test(path))
    .map((path) => ({ path, text: readFileSync(join(DIST, path), 'utf8') }))

/** The ids a built page has, which is what a link's `#fragment` has to name. */
const builtAnchors = (() => {
  const cache = new Map()
  return (pathname) => {
    if (!cache.has(pathname)) {
      const html = readIfExists(`${pathname.slice(1)}index.html`)
      cache.set(pathname, html === undefined ? undefined : new Set([...html.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => id)))
    }
    return cache.get(pathname)
  }
})()

/** The built page-data chunk of a page: `assets/<path with _ for />.md.<hash>.js`, not its `.lean.js` twin. */
const pageDataChunkOf = (page) => {
  const name = page.kind === 'root' ? 'index' : page.slug === '' ? `${page.lang}_index` : `${page.lang}_${page.slug}_index`
  const assets = existsSync(join(DIST, 'assets')) ? readdirSync(join(DIST, 'assets')) : []
  const file = assets.find((candidate) => new RegExp(`^${name}\\.md\\.[\\w-]+\\.js$`).test(candidate))
  return file === undefined ? undefined : readFileSync(join(DIST, 'assets', file), 'utf8')
}

const faqItemsOf = (page) =>
  page.kind === 'page' && page.slug === 'faq' ? extractFaqItems(readFileSync(join(DOCS, sourceFile(page.lang, 'faq')), 'utf8')) : undefined

function checkDiscovery() {
  const problems = []
  const sitemap = readIfExists('sitemap.xml')
  if (sitemap === undefined) problems.push('sitemap.xml was not generated')
  else problems.push(...sitemapProblems(sitemap, ALL_PAGE_URLS), ...sitemapHeadProblems(sitemap, readIfExists))

  const pages = [
    [{ kind: 'root' }, 'index.html'],
    ...LOCALES.flatMap((lang) =>
      PAGE_SLUGS.map((slug) => [{ kind: 'page', lang, slug }, `${lang}/${slug === '' ? '' : `${slug}/`}index.html`]),
    ),
    [{ kind: 'notFound' }, '404.html'],
  ]
  for (const [page, file] of pages) {
    const html = readIfExists(file)
    if (html === undefined) problems.push(`${file} was not generated`)
    else problems.push(...pageDiscoveryProblems(page, html, { faqItems: faqItemsOf(page) }))
  }

  const managed = pages
    .filter(([page]) => page.kind !== 'notFound')
    .map(([page, file]) => ({ page, label: file === 'index.html' ? '/' : `/${file.replace(/index\.html$/, '')}`, chunk: pageDataChunkOf(page) }))
  problems.push(...pageDataHeadProblems(managed, { faqItemsOf }))

  const expected = discoveryFiles((relativePath) => readFileSync(join(DOCS, relativePath), 'utf8'))
  problems.push(...generatedFileProblems(readIfExists, { expected, exists: (path) => existsSync(join(DIST, path)), anchorsOf: builtAnchors }))
  problems.push(...apexUrlProblems(builtTextFiles()))

  if (problems.length) throw new Error(`${problems.length} discovery problem(s) in the built site:\n\n  ${problems.join('\n  ')}`)
  return pages.length
}

function main() {
  if (process.argv.includes(SELF_TEST_FLAG)) {
    runSelfTest()
    return
  }

  const total = assertUrlContract({
    locales: LOCALES,
    pages: CONTENT_PAGE_SLUGS,
    fileExists: (file) => existsSync(join(DIST, file)),
    entriesIn: (lang) => (existsSync(join(DIST, lang)) ? readdirSync(join(DIST, lang)) : []),
  })

  console.log(`URL contract holds: all ${total} live URLs are backed by a file.`)

  const inspected = checkDiscovery()
  console.log(`Discovery contract holds: the sitemap against ${inspected} pages' heads, their route-managed head data, structured data and robots, every Markdown mirror in full and the llms pair.`)
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
