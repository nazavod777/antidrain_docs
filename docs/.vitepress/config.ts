import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { defineConfigWithTheme, type DefaultTheme, type HeadConfig, type MarkdownOptions, type PageData } from 'vitepress'
import {
  CODE_COPY_TITLE,
  PLACES,
  RU_CHROME_LABELS,
  RU_LANG_MENU_LABEL,
  RU_SEARCH_KEY_LABELS,
  SKIP_TO_CONTENT,
  SOCIAL_URLS,
  THEME_SWITCH_TITLE,
  chromeLabelsPlugin,
  localeOfSource,
  permalinkLabel,
  placeUrl,
  type ChromeLabels,
} from './chromeLabels'
import { slugify } from './slugify'
import { THEME_FILES, readPageColour } from './scripts/check-contrast.mjs'
import { GROUPS, LABELS, LOCALES, type Locale } from './pages'
import { alternatesFor, classifySource, discoveryFiles, jsonLdForPage, mirrorUrl, serializeJsonLd } from './discovery'

const SITE = 'https://docs.antidrain.me'

/** The indexable pages' robots directive: the full snippet and image preview, no cap on either. */
const INDEXABLE_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1'

/** A sitemap URL (`en/faq/`, `en/`, `''` for the root) as the source path `alternatesFor` reads. */
const sitemapSource = (url: string) => (url === '' ? 'index.md' : url.endsWith('/') ? `${url}index.md` : `${url}.md`)

// GROUPS and LABELS live in ./pages.ts, which check-urls.mjs, check-layout.mjs
// and check-slugs.mjs also read. Importing it here is what makes those three
// agree with the sidebar; the module asserts on load that every page carries a
// label in both locales, because nothing typechecks this file.

const sidebar = (lang: Locale) =>
  GROUPS.map(({ key, pages }) => ({
    text: LABELS[lang].groups[key],
    // `collapsed` is deliberately absent. Setting it (even to false) makes
    // VitePress render the group header as role="button" wrapping the item
    // link, which axe flags as nested-interactive. Five fixed groups of two to
    // four pages do not need collapsing anyway.
    items: pages.map((page) => ({
      text: LABELS[lang].pages[page],
      // Trailing slash on purpose. `rewrites` below turns every page into
      // `<page>/index.md`, so the served URL is `/ru/quick-start/`, and
      // VitePress decides which sidebar item is the current one by comparing
      // that string to this link — its normalize() strips hashes and `.md`,
      // never a trailing slash. Without the slash NO item is ever marked
      // is-active, which cost the sidebar its "you are here" state entirely.
      link: page === '' ? `/${lang}/` : `/${lang}/${page}/`,
    })),
  }))

/**
 * The live site serves directory URLs (`/ru/quick-start/`). Rewriting flat
 * sources into `<page>/index.md` keeps that shape byte for byte, so every
 * shared link and search result survives the migration. Verified by
 * scripts/check-urls.mjs against the deployed URL list.
 */
const rewrites = Object.fromEntries(
  LOCALES.flatMap((lang) =>
    GROUPS.flatMap(({ pages }) =>
      pages
        .filter((page) => page !== '')
        .map((page) => [`${lang}/${page}.md`, `${lang}/${page}/index.md`]),
    ),
  ),
)

/**
 * The browser's own chrome — the mobile address bar — painted in the page colour. Read from the
 * vendored tokens rather than written here: this used to be a literal of the pre-V1 page colour,
 * `#0a0a0f`, and it stayed that while tokens.css moved to V1 underneath it. Read by check:contrast's
 * own CSS reader over the theme files it reads — comments stripped, the top-level `:root` blocks
 * merged in import order, `@media` skipped, aliases followed from one file into another — so the
 * value is the dark default theme's, not a `--color-bg-primary: #…` quoted in a comment and not the
 * forced-colours remap, which says `Canvas` and is no colour a browser chrome can take.
 */
const PAGE_COLOUR = readPageColour(
  Object.fromEntries(THEME_FILES.map((file) => [file, readFileSync(new URL(`./theme/${file}`, import.meta.url), 'utf8')])),
)

type MarkdownIt = Parameters<NonNullable<MarkdownOptions['config']>>[0]

/** The default theme's config plus the labels chromeLabels.ts wires into its components. */
type DocsThemeConfig = DefaultTheme.Config & { chromeLabels?: ChromeLabels }

/**
 * A heading's permalink is named after the heading's RENDERED text.
 *
 * VitePress names it from the heading's markdown source (`state.tokens[idx + 1].content`), so a
 * heading pinned to its deployed anchor — `## Text {#old-anchor}`, which AGENTS.md requires
 * whenever a heading's wording changes — announced the pin as part of its name: "Permalink to
 * "1. Откройте рабочую область {#1-otkroyte-workspace}"". The attrs plugin has already moved the
 * pin into the heading's `id` and out of the inline children by the time this runs, so the
 * children are exactly what the reader sees. The pin itself, and with it every anchor
 * `check:slugs` holds, is untouched: only the link's name changes — and on a Russian page it is
 * Russian (chromeLabels.ts), where VitePress says "Permalink to" in every locale.
 *
 * Registered last, so it runs after both the attrs plugin and markdown-it-anchor have run.
 */
const PERMALINK_CLASS = 'header-anchor'
const TEXT_TOKEN_TYPES = new Set(['text', 'code_inline', 'emoji'])

function nameHeadingPermalinks(md: MarkdownIt) {
  md.core.ruler.push('docs_permalink_names', (state) => {
    const locale = localeOfSource(state.env?.relativePath)
    for (let index = 0; index < state.tokens.length; index++) {
      if (state.tokens[index].type !== 'heading_open') continue
      const children = state.tokens[index + 1]?.children ?? []
      let permalink = null
      let insidePermalink = false
      const shown: string[] = []
      for (const child of children) {
        if (child.type === 'link_open' && child.attrGet('class') === PERMALINK_CLASS) {
          permalink = child
          insidePermalink = true
        } else if (insidePermalink && child.type === 'link_close') {
          insidePermalink = false
        } else if (!insidePermalink && TEXT_TOKEN_TYPES.has(child.type)) {
          shown.push(child.content)
        }
      }
      if (!permalink) continue
      permalink.attrSet('aria-label', permalinkLabel(locale, shown.join('').replace(/\s+/g, ' ').trim()))
    }
  })
}

/**
 * The copy button's title in the page's locale. VitePress takes one `codeCopyButtonTitle` for the
 * whole site and bakes it into every code block, so it is rewritten here, per page, around the
 * fence renderer VitePress wrapped — which `config(md)` runs after.
 */
const COPY_TITLE_ATTRIBUTE = (title: string) => `<button title="${title}" class="copy">`

function localiseCodeCopyTitle(md: MarkdownIt) {
  const renderFence = md.renderer.rules.fence
  if (!renderFence) throw new Error('config.ts: VitePress no longer renders fences, so nothing carries the copy title')
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    const html = renderFence(tokens, index, options, env, self)
    const locale = localeOfSource(env?.relativePath)
    if (locale === 'en') return html
    const english = COPY_TITLE_ATTRIBUTE(CODE_COPY_TITLE.en)
    if (!html.includes(english)) {
      throw new Error(`config.ts: a code block no longer carries ${english}, so its title stays English on ${env?.relativePath}`)
    }
    return html.replace(english, COPY_TITLE_ATTRIBUTE(CODE_COPY_TITLE[locale]))
  }
}

const workspaceNav = (lang: Locale) => [{ text: PLACES[lang].openWorkspace, link: placeUrl(lang, 'workspace') }]

const footerFor = (lang: Locale) => ({
  message: `<a href="${placeUrl(lang, 'home')}">antidrain.me</a> · <a href="${placeUrl(lang, 'workspace')}">${PLACES[lang].workspace}</a> · <a href="${placeUrl(lang, 'referral')}">${PLACES[lang].referral}</a>`,
  copyright: 'AntiDrain',
})

/** Describes the social card, not the page — see the head block below. */
const OG_IMAGE_ALT = 'AntiDrain Docs — how to rescue assets from a compromised wallet.'

const social = {
  telegram: 'M21.8 4.6 18.5 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L5.9 13.5 1 12c-1-.3-1-1 .2-1.5L20.4 3.1c.9-.3 1.7.2 1.4 1.5Z',
  // The glyph spans x = 1.25 … 22.75, so its ink is centred on the 24-unit viewBox (12). The mark
  // as first drawn spanned 2 … 23.5 and sat 0.75 units right of centre in its 44px hit box.
  x: 'M18.15 2h3.3l-7.2 8.2L22.75 22h-6.6l-5.2-6.8L5.05 22H1.75l7.7-8.8L1.25 2h6.8l4.7 6.2L18.15 2Zm-1.2 17.9h1.8L7.05 4H5.15l11.8 15.9Z',
}

const socialLinks = [
  { icon: { svg: `<svg viewBox="0 0 24 24"><path d="${social.telegram}"/></svg>` }, link: SOCIAL_URLS.telegram, ariaLabel: 'Telegram' },
  { icon: { svg: `<svg viewBox="0 0 24 24"><path d="${social.x}"/></svg>` }, link: SOCIAL_URLS.x, ariaLabel: 'X' },
]

/**
 * Local search.
 *
 * Must live at site level: VitePress turns local search on via a build-time
 * global derived from this key, so it cannot be scoped per locale — moving it
 * into the locale blocks disables search everywhere.
 *
 * Consequence worth knowing: VitePress builds ONE INDEX PER LOCALE and
 * VPLocalSearchBox only loads the current locale's. The root locale holds a
 * single page (the language picker), so a search launched from `/` can match
 * nothing but that page. The picker therefore suppresses the search UI
 * itself — see docs/index.md and the `:has(.docs-landing)` rule in prose.css.
 */
const search = {
  provider: 'local',
  options: {
    // Results stay within the current locale, so a Russian query never returns
    // the English twin of the same page.
    locales: {
      ru: {
        translations: {
          button: { buttonText: 'Поиск', buttonAriaLabel: 'Поиск по документации' },
          modal: {
            displayDetails: 'Показать подробнее',
            resetButtonTitle: 'Очистить',
            backButtonTitle: 'Закрыть',
            noResultsText: 'Ничего не найдено',
            footer: {
              selectText: 'выбрать',
              navigateText: 'навигация',
              closeText: 'закрыть',
              // Without these the key hints were announced as "enter", "up arrow", "escape".
              ...RU_SEARCH_KEY_LABELS,
            },
          },
        },
      },
    },
  },
} as const

/**
 * The head tags only a crawler reads, for one page: the indexable robots directive, the structured
 * data and — on every page but the root picker, which has no mirror — the pointer to the page's
 * Markdown mirror. Returned as route-managed head data for `transformPageData`.
 *
 * Only the FAQ's JSON-LD is built from the page's text, so only it is read from disk, from the
 * authored path VitePress keeps in `pageData.filePath` (the rewritten `relativePath` names no file).
 */
function discoveryHeadFor(pageData: PageData, srcDir: string): HeadConfig[] {
  const head: HeadConfig[] = [['meta', { name: 'robots', content: INDEXABLE_ROBOTS }]]
  const source = classifySource(pageData.relativePath)
  if (source?.kind === 'page') {
    head.push(['link', { rel: 'alternate', type: 'text/markdown', href: mirrorUrl(source.lang, source.slug) }])
  }
  const markdown = source?.kind === 'page' && source.slug === 'faq' ? readFileSync(join(srcDir, pageData.filePath), 'utf8') : undefined
  const graph = jsonLdForPage({
    relativePath: pageData.relativePath,
    title: pageData.frontmatter.title ?? pageData.title,
    description: pageData.frontmatter.description ?? pageData.description,
    lastUpdated: pageData.lastUpdated,
    markdown,
  })
  if (graph) head.push(['script', { type: 'application/ld+json' }, serializeJsonLd(graph)])
  return head
}

export default defineConfigWithTheme<DocsThemeConfig>({
  title: 'AntiDrain Docs',
  description: 'Documentation for AntiDrain EVM wallet rescue workflows.',
  lang: 'en',
  cleanUrls: true,
  rewrites,

  // Dark is the default because the product is dark-only; the toggle stays so
  // the light theme is reachable.
  appearance: 'dark',
  lastUpdated: true,
  sitemap: {
    hostname: SITE,
    // VitePress groups pages into hreflang sets by file name under each locale folder, and the root
    // picker's `index.md` shares that name with both locale indexes — so it grouped three pages and
    // wrote `hreflang="en"` twice on the English home. The same function that writes each page's
    // `<link rel="alternate">` writes its sitemap alternates, so the two cannot disagree again.
    transformItems: (items) =>
      items.map((item) => {
        const alternates = alternatesFor(sitemapSource(item.url))
        return alternates ? { ...item, links: Object.entries(alternates).map(([lang, url]) => ({ lang, url })) } : item
      }),
  },

  head: [
    ['link', { rel: 'icon', href: '/favicon.ico', sizes: '64x64' }],
    ['link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }],
    ['meta', { name: 'theme-color', content: PAGE_COLOUR }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'AntiDrain Docs' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    // One card for both locales, in English. Generated by
    // scripts/shoot-og-image.mjs — see its header for why it is type and not a
    // screenshot of the product. The dimensions are declared because some
    // crawlers reserve the space before the file arrives, and the alt text is
    // what a screen reader announces for a shared link.
    ['meta', { property: 'og:image', content: `${SITE}/og-image.jpg` }],
    ['meta', { property: 'og:image:width', content: '2400' }],
    ['meta', { property: 'og:image:height', content: '1260' }],
    ['meta', { property: 'og:image:alt', content: OG_IMAGE_ALT }],
    ['meta', { name: 'twitter:image', content: `${SITE}/og-image.jpg` }],
    ['meta', { name: 'twitter:image:alt', content: OG_IMAGE_ALT }],
  ],

  // Per-page canonical, og:title and og:description. The old build stamped one
  // og:title on all 26 pages.
  transformPageData(pageData, { siteConfig }) {
    const path = pageData.relativePath.replace(/((^|\/)index)?\.md$/, '$2')
    const title = pageData.frontmatter.title ?? pageData.title
    const description = pageData.frontmatter.description ?? pageData.description

    pageData.frontmatter.head ??= []
    pageData.frontmatter.head.push(
      ['link', { rel: 'canonical', href: `${SITE}/${path}` }],
      ['meta', { property: 'og:url', content: `${SITE}/${path}` }],
      ['meta', { property: 'og:title', content: title ? `${title} · AntiDrain Docs` : 'AntiDrain Docs' }],
      ['meta', { name: 'twitter:title', content: title ? `${title} · AntiDrain Docs` : 'AntiDrain Docs' }],
    )
    if (description) {
      pageData.frontmatter.head.push(
        ['meta', { property: 'og:description', content: description }],
        ['meta', { name: 'twitter:description', content: description }],
      )
    }

    // The RU and EN trees are 1:1, so every localised page has a counterpart. Declaring both plus
    // x-default stops search engines treating the two as duplicates and lets them serve the right
    // language. The sitemap's alternates come from the same function — see `sitemap` above.
    const alternates = alternatesFor(pageData.relativePath)
    if (alternates) {
      for (const [hreflang, href] of Object.entries(alternates)) {
        pageData.frontmatter.head.push(['link', { rel: 'alternate', hreflang, href }])
      }
    }

    // What only a crawler reads — the robots directive, the structured data and the pointer to the
    // page's Markdown mirror — is route-managed head data too, for the same reason as the tags above:
    // VitePress's client router diffs `frontmatter.head` on every navigation, so a reader who goes
    // from the root picker to the FAQ and on to Safety has the previous page's JSON-LD removed and
    // the next one's added, instead of keeping the first page's graph for the whole session. Tags
    // written by `transformHead` are pre-rendered only and never touched again. This mutates the
    // in-memory page data at build time; the `.md` frontmatter on disk stays `title` and `description`.
    pageData.frontmatter.head.push(...discoveryHeadFor(pageData, siteConfig.srcDir))
  },

  /**
   * The 404 is `noindex` and carries nothing else — structured data on a page that says "not found"
   * would describe a page that is not there. VitePress renders it from a fixed page-data stub that
   * never passes through `transformPageData`, so its robots tag is the one head tag that has to be
   * written here, by its source name `404.md`. Every other page's discovery tags are route-managed
   * (see `discoveryHeadFor`).
   */
  transformHead({ page }) {
    return page === '404.md' ? [['meta', { name: 'robots', content: 'noindex, nofollow' }]] : []
  },

  /**
   * The Markdown mirrors and the two llms files, written beside the pages they describe. After the
   * build, not during it: they are plain text derived from the sources, and VitePress would take
   * `public/` files only as they stood before it started.
   */
  buildEnd(siteConfig) {
    const files = discoveryFiles((relativePath) => readFileSync(join(siteConfig.srcDir, relativePath), 'utf8'))
    for (const [relativePath, text] of Object.entries(files)) {
      const target = join(siteConfig.outDir, relativePath)
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, text)
    }
  },

  markdown: {
    // The one slug implementation. Russian headings stay ASCII so the deep
    // links that are already in circulation keep resolving.
    anchor: { slugify },
    theme: { light: 'github-light', dark: 'github-dark' },
    config(md) {
      // VitePress puts `display: block; overflow-x: auto` on the table itself,
      // which makes it scroll but leaves the columns content-sized instead of
      // filling the measure. We want real table layout AND horizontal
      // scrolling, so the table gets its own scroll container. Without this a
      // wide table pushes the whole page sideways — 6px at 390px on
      // rescue-actions, which is exactly the bug this fixes.
      // tabindex="0" because a scrollable box must be reachable by keyboard —
      // otherwise a keyboard user cannot scroll a wide table at all. axe flags
      // this as scrollable-region-focusable, and check:layout caught it on
      // rescue-actions at 390px. VitePress does the same on its code blocks.
      // The outer frame does not scroll, so the edge shades drawn on it stay
      // put while the table moves under them (prose.css).
      md.renderer.rules.table_open = () =>
        '<div class="vp-table-frame">\n<div class="vp-table-scroll" tabindex="0">\n<table>\n'
      md.renderer.rules.table_close = () => '</table>\n</div>\n</div>\n'

      nameHeadingPermalinks(md)
      localiseCodeCopyTitle(md)
    },
  },

  // VitePress hardcodes five of its screen-reader labels in English; see chromeLabels.ts.
  vite: { plugins: [chromeLabelsPlugin()] },

  locales: {
    root: {
      label: 'AntiDrain Docs',
      lang: 'en',
      themeConfig: { sidebar: [], nav: [] },
    },
    ru: {
      label: 'Русский',
      lang: 'ru',
      title: 'AntiDrain Docs',
      description: 'Документация по спасению EVM-кошельков с AntiDrain.',
      themeConfig: {
        sidebar: sidebar('ru'),
        nav: workspaceNav('ru'),
        footer: footerFor('ru'),
        outline: { level: [2, 3], label: 'На этой странице' },
        docFooter: { prev: 'Предыдущая', next: 'Следующая' },
        sidebarMenuLabel: 'Разделы',
        returnToTopLabel: 'Наверх',
        darkModeSwitchLabel: 'Тема',
        lastUpdatedText: 'Обновлено',
        // What only a screen reader hears — chromeLabels.ts, and "Theme chrome labels" in AGENTS.md.
        skipToContentLabel: SKIP_TO_CONTENT.ru,
        lightModeSwitchTitle: THEME_SWITCH_TITLE.ru.toLight,
        darkModeSwitchTitle: THEME_SWITCH_TITLE.ru.toDark,
        langMenuLabel: RU_LANG_MENU_LABEL,
        chromeLabels: RU_CHROME_LABELS,
        // Copied from the site's `src/constants/translations/notFound.ts`, not written here.
        notFound: {
          title: 'Страница не найдена',
          quote:
            'Страница, которую вы ищете, не существует или была перемещена. Проверьте адрес или вернитесь на известную страницу.',
          linkLabel: 'На главную',
          linkText: 'На главную',
        },
      },
    },
    en: {
      label: 'English',
      lang: 'en',
      title: 'AntiDrain Docs',
      description: 'Documentation for AntiDrain EVM wallet rescue workflows.',
      themeConfig: {
        sidebar: sidebar('en'),
        nav: workspaceNav('en'),
        outline: { level: [2, 3], label: 'On this page' },
      },
    },
  },

  themeConfig: {
    search,
    // The root and `en` inherit these; `ru` overrides them — chromeLabels.ts.
    skipToContentLabel: SKIP_TO_CONTENT.en,
    lightModeSwitchTitle: THEME_SWITCH_TITLE.en.toLight,
    darkModeSwitchTitle: THEME_SWITCH_TITLE.en.toDark,
    logo: '/antidrain-mark-64.png',
    siteTitle: 'AntiDrain',
    socialLinks,
    externalLinkIcon: true,
    // The root and `en` inherit this; `ru` overrides it. Copied from the site's
    // `src/constants/translations/notFound.ts`, not written here.
    notFound: {
      title: 'Page not found',
      quote:
        'The page you are looking for does not exist or has been moved. Check the URL or head back to a known page.',
      linkLabel: 'Go Home',
      linkText: 'Go Home',
    },
    // The root and `en` inherit this; `ru` overrides it. The root landing is the only page that
    // shows a footer at all — VitePress hides it on every page with a sidebar.
    footer: footerFor('en'),
  },
})
