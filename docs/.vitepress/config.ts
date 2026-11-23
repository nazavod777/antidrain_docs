import { readFileSync } from 'node:fs'
import { defineConfigWithTheme, type DefaultTheme, type MarkdownOptions } from 'vitepress'
import {
  CODE_COPY_TITLE,
  RU_CHROME_LABELS,
  RU_LANG_MENU_LABEL,
  RU_SEARCH_KEY_LABELS,
  SKIP_TO_CONTENT,
  chromeLabelsPlugin,
  localeOfSource,
  permalinkLabel,
  type ChromeLabels,
} from './chromeLabels'
import { slugify } from './slugify'
import { GROUPS, LABELS, LOCALES, type Locale } from './pages'

const SITE = 'https://docs.antidrain.me'
const APP = 'https://antidrain.me'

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
 * `#0a0a0f`, and it stayed that while tokens.css moved to V1 underneath it. The first match is the
 * dark `:root` value, which is the default theme; the forced-colours remap later in the file says
 * `Canvas`, which is no hex and is not what a browser chrome can take.
 */
const PAGE_COLOUR = (() => {
  const tokens = readFileSync(new URL('./theme/tokens.css', import.meta.url), 'utf8')
  const match = /--color-bg-primary:\s*(#[0-9a-f]{6});/i.exec(tokens)
  if (!match) throw new Error('theme/tokens.css no longer defines --color-bg-primary as a hex colour')
  return match[1]
})()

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

/**
 * The two places in the product the header and the footer link to, named as the site names them —
 * copied from `src/constants/translations/` in antidrain_site, never written here: `nav.workspace`
 * and `nav.referral` (appChrome.ts), and the CTA from `notFound.openWorkspace` (notFound.ts). The
 * docs used to have names of their own, "Open workspace" / «Открыть workspace» and
 * "workspace · affiliate" in both locales. `check:layout` fails on either coming back.
 */
const PLACES = {
  en: { openWorkspace: 'Open Workspace', workspace: 'Workspace', referral: 'Affiliate Program' },
  ru: { openWorkspace: 'Открыть рабочую область', workspace: 'Рабочая область', referral: 'Партнёрская программа' },
} as const satisfies Record<Locale, Record<string, string>>

const workspaceNav = (lang: Locale) => [{ text: PLACES[lang].openWorkspace, link: `${APP}/workspace` }]

const footerFor = (lang: Locale) => ({
  message: `<a href="${APP}">antidrain.me</a> · <a href="${APP}/workspace">${PLACES[lang].workspace}</a> · <a href="${APP}/affiliate">${PLACES[lang].referral}</a>`,
  copyright: 'AntiDrain',
})

/** Describes the social card, not the page — see the head block below. */
const OG_IMAGE_ALT = 'AntiDrain Docs — how to rescue assets from a compromised wallet.'

const social = {
  telegram: 'M21.8 4.6 18.5 20c-.2 1.1-.9 1.4-1.8.9l-5-3.7-2.4 2.3c-.3.3-.5.5-1 .5l.4-5.1 9.3-8.4c.4-.4-.1-.6-.6-.2L5.9 13.5 1 12c-1-.3-1-1 .2-1.5L20.4 3.1c.9-.3 1.7.2 1.4 1.5Z',
  x: 'M18.9 2h3.3l-7.2 8.2L23.5 22h-6.6l-5.2-6.8L5.8 22H2.5l7.7-8.8L2 2h6.8l4.7 6.2L18.9 2Zm-1.2 17.9h1.8L7.8 4H5.9l11.8 15.9Z',
}

const socialLinks = [
  { icon: { svg: `<svg viewBox="0 0 24 24"><path d="${social.telegram}"/></svg>` }, link: 'https://t.me/bio_nazavod', ariaLabel: 'Telegram' },
  { icon: { svg: `<svg viewBox="0 0 24 24"><path d="${social.x}"/></svg>` }, link: 'https://x.com/nazavod777', ariaLabel: 'X' },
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
  sitemap: { hostname: SITE },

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
  transformPageData(pageData) {
    const path = pageData.relativePath.replace(/((^|\/)index)?\.md$/, '$2')
    const title = pageData.frontmatter.title ?? pageData.title
    const description = pageData.frontmatter.description ?? pageData.description
    const locale = /^(ru|en)\//.exec(pageData.relativePath)?.[1]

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

    // The RU and EN trees are 1:1, so every localised page has a counterpart.
    // Declaring both plus x-default stops search engines treating the two as
    // duplicates and lets them serve the right language.
    if (locale) {
      const counterpart = path.replace(/^(ru|en)\//, '')
      pageData.frontmatter.head.push(
        ['link', { rel: 'alternate', hreflang: 'ru', href: `${SITE}/ru/${counterpart}` }],
        ['link', { rel: 'alternate', hreflang: 'en', href: `${SITE}/en/${counterpart}` }],
        ['link', { rel: 'alternate', hreflang: 'x-default', href: `${SITE}/` }],
      )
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
        lightModeSwitchTitle: 'Светлая тема',
        darkModeSwitchTitle: 'Тёмная тема',
        lastUpdatedText: 'Обновлено',
        // What only a screen reader hears — chromeLabels.ts, and "Theme chrome labels" in AGENTS.md.
        skipToContentLabel: SKIP_TO_CONTENT.ru,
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
    // The root and `en` inherit this; `ru` overrides it — chromeLabels.ts.
    skipToContentLabel: SKIP_TO_CONTENT.en,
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
