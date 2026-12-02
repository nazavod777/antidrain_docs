import type { Plugin } from 'vite'

/**
 * What a screen reader hears from the theme's own chrome — the labels a sighted reader is never
 * shown — in each locale.
 *
 * VitePress ships these in English. Some its config can carry per locale (`skipToContentLabel`,
 * `langMenuLabel`, the search dialog's translations), and `config.ts` sets those. Five it hardcodes
 * in its components, and one more is built by the markdown renderer; until this file existed, every
 * Russian page announced "Skip to content", "mobile navigation", "Main Navigation", "Permalink to
 * "…"" and the rest to a Russian voice. `check:layout` reads every one of them on every Russian page,
 * so a label added here and not wired, or a VitePress upgrade that adds a new English one, fails the
 * build.
 *
 * In English each label falls back to VitePress's own string, byte for byte — except where the
 * site names the same control, which it then names in both languages: the skip link and the theme
 * switch here, the EN/RU toggle in LangToggle.vue. The strings are the vocabulary table "Theme
 * chrome labels" in AGENTS.md.
 */

/**
 * The product the docs' chrome links to — the canonical host. The bare `antidrain.me` answers with a
 * 308 to this one (`antidrain_site/vercel.json`), so linking it would hand every reader a redirect
 * and leave the address bar showing a host the page never wrote.
 */
export const APP = 'https://www.antidrain.me'

/**
 * The two places in the product the header and the footer link to, named as the site names them —
 * copied from `src/constants/translations/` in antidrain_site, never written here: `nav.workspace`
 * and `nav.referral` (appChrome.ts), and the header button from `notFound.openWorkspace`
 * (notFound.ts). The docs used to have names of their own, "Open workspace" / «Открыть workspace»
 * and "workspace · affiliate" in both locales. `config.ts` builds the header and the footer from
 * this, and `check:layout` reads what they render against it, link by link.
 */
export const PLACES = {
  en: { openWorkspace: 'Open Workspace', workspace: 'Workspace', referral: 'Affiliate Program' },
  ru: { openWorkspace: 'Открыть рабочую область', workspace: 'Рабочая область', referral: 'Партнёрская программа' },
} as const

/** Where each place lives, relative to APP, in the unprefixed (English) form. */
export const PLACE_PATHS = { workspace: '/workspace', referral: '/affiliate' } as const

export type Place = keyof typeof PLACE_PATHS

/** The language prefix the site writes into a path: English is unprefixed, Russian is under `/ru`. */
const ROUTE_PREFIX = { en: '', ru: '/ru' } as const

/**
 * The full URL of a place in the product, in the reader's language. The site serves every route
 * twice — `/workspace` and `/ru/workspace` — so a Russian page links the Russian one rather than
 * sending a Russian reader to the English screen. `home` is the landing page: `/` in English,
 * `/ru` (no trailing slash, as the site writes it) in Russian. Mirrors `applyLangPrefix` in the
 * site's `src/constants/routeLocales.ts`.
 */
export const placeUrl = (lang: ChromeLocale, place: Place | 'home'): string => {
  const path = place === 'home' ? '/' : PLACE_PATHS[place]
  if (path === '/') return lang === 'ru' ? `${APP}${ROUTE_PREFIX.ru}` : `${APP}/`
  return `${APP}${ROUTE_PREFIX[lang]}${path}`
}

/**
 * Where the header's social links go. Here rather than in config.ts because check-layout.mjs needs
 * them too: the keyboard walk must reach each link by its address — counted by class, Telegram
 * reached stood in for X, which had left the Tab order.
 */
export const SOCIAL_URLS = { telegram: 'https://t.me/bio_nazavod', x: 'https://x.com/nazavod777' } as const

/** The labels VitePress hardcodes, as `themeConfig.chromeLabels` — read by the transform below. */
export interface ChromeLabels {
  /** The header's link list (`VPNavBarMenu`, visually hidden). */
  mainNav: string
  /** The hamburger that opens the navigation screen below 768px (`VPNavBarHamburger`). */
  mobileNav: string
  /** The "…" flyout holding the language, theme and social links (`VPNavBarExtra`). */
  extraNav: string
  /** The sidebar's landmark (`VPSidebar`, visually hidden). */
  sidebarNav: string
  /** The previous / next pair under a page (`VPDocFooter`, visually hidden). */
  pager: string
}

export const RU_CHROME_LABELS: ChromeLabels = {
  mainNav: 'Основная навигация',
  mobileNav: 'Меню',
  extraNav: 'Дополнительное меню',
  sidebarNav: 'Навигация по разделам',
  pager: 'Соседние страницы',
}

/**
 * The site's `app.skipToMain` (`src/constants/translations/appChrome.ts`), copied, in both
 * languages. VitePress's own English is "Skip to content".
 */
export const SKIP_TO_CONTENT: Record<ChromeLocale, string> = {
  en: 'Skip to main content',
  ru: 'Перейти к основному контенту',
}

/**
 * The Dark / Light switch's name, which says the theme a press switches to: `lightModeSwitchTitle`
 * while dark, `darkModeSwitchTitle` while light. The site's header switch names the same action the
 * same way — `theme.switchToLight` and `theme.switchToDark` (`src/constants/translations/
 * themeChrome.ts`) — so both languages are its strings, copied. VitePress's own English happens to
 * match; it is set here anyway, so the English stays the site's if either side rewords it.
 */
export const THEME_SWITCH_TITLE: Record<ChromeLocale, { toLight: string; toDark: string }> = {
  en: { toLight: 'Switch to light theme', toDark: 'Switch to dark theme' },
  ru: { toLight: 'Включить светлую тему', toDark: 'Включить тёмную тему' },
}

/** The language flyout's button. The site has no such menu — its toggle is LangToggle's twin. */
export const RU_LANG_MENU_LABEL = 'Выбрать язык'

/** The search dialog's key hints, which VitePress names in English when a locale leaves them out. */
export const RU_SEARCH_KEY_LABELS = {
  selectKeyAriaLabel: 'клавиша Enter',
  navigateUpKeyAriaLabel: 'стрелка вверх',
  navigateDownKeyAriaLabel: 'стрелка вниз',
  closeKeyAriaLabel: 'клавиша Esc',
} as const

export type ChromeLocale = 'en' | 'ru'

/** The locale a markdown file renders in, from its path under `docs/`. The root landing is English. */
export const localeOfSource = (relativePath: unknown): ChromeLocale =>
  typeof relativePath === 'string' && relativePath.startsWith('ru/') ? 'ru' : 'en'

/**
 * A heading's permalink, named after the text the heading shows. English is VitePress's wording.
 * A Russian heading that already quotes a name — «Что такое «Перевод по подписи (Permit)»?» — has
 * its own quotes turned into the inner pair „…“, as Russian typography nests them.
 */
export const permalinkLabel = (locale: ChromeLocale, headingText: string) =>
  locale === 'ru'
    ? `Ссылка на раздел «${headingText.replaceAll('«', '„').replaceAll('»', '“')}»`
    : `Permalink to "${headingText}"`

/**
 * The copy button on a code block. VitePress takes ONE title for the whole site, so `config.ts`
 * rewrites it per page; the "Copied" flash needs nothing, VitePress localises it by `:lang(ru)`.
 */
export const CODE_COPY_TITLE: Record<ChromeLocale, string> = {
  en: 'Copy Code',
  ru: 'Скопировать код',
}

/**
 * One hardcoded label in one VitePress component: the exact source text that holds it, and the
 * English word inside that text that becomes `chromeLabels.<key> ?? '<English>'`.
 */
interface LabelSite {
  component: string
  key: keyof ChromeLabels
  needle: string
  english: string
  /** How the replaced needle reads, given the expression that yields the label. */
  rewrite: (expression: string) => string
}

const LABEL_SITES: LabelSite[] = [
  {
    component: 'VPNavBarHamburger.vue',
    key: 'mobileNav',
    needle: 'aria-label="mobile navigation"',
    english: 'mobile navigation',
    rewrite: (expression) => `:aria-label="${expression}"`,
  },
  {
    component: 'VPNavBarExtra.vue',
    key: 'extraNav',
    needle: 'label="extra navigation"',
    english: 'extra navigation',
    rewrite: (expression) => `:label="${expression}"`,
  },
  {
    component: 'VPNavBarMenu.vue',
    key: 'mainNav',
    needle: 'class="visually-hidden">\n      Main Navigation\n',
    english: 'Main Navigation',
    rewrite: (expression) => `class="visually-hidden">\n      {{ ${expression} }}\n`,
  },
  {
    component: 'VPSidebar.vue',
    key: 'sidebarNav',
    needle: 'id="sidebar-aria-label">\n        Sidebar Navigation\n',
    english: 'Sidebar Navigation',
    rewrite: (expression) => `id="sidebar-aria-label">\n        {{ ${expression} }}\n`,
  },
  {
    component: 'VPDocFooter.vue',
    key: 'pager',
    needle: 'id="doc-footer-aria-label">Pager</span>',
    english: 'Pager',
    rewrite: (expression) => `id="doc-footer-aria-label">{{ ${expression} }}</span>`,
  },
]

const THEME_COMPONENT = /\/vitepress\/dist\/client\/theme-default\/components\/(VP\w+\.vue)$/
const SCRIPT_SETUP_OPENING = /<script\b[^>]*\bsetup\b[^>]*>\n/
/** A name of our own, so the injected binding cannot collide with the component's `theme`. */
const THEME_BINDING = 'docsChromeTheme'
const INJECTED_SETUP =
  `import { useData as useDocsChromeData } from '../composables/data'\n` +
  `const { theme: ${THEME_BINDING} } = useDocsChromeData()\n`

const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1

/** The component's source with its labels wired to `chromeLabels`. Throws when it no longer fits. */
export function wireChromeLabels(component: string, source: string): string {
  const sites = LABEL_SITES.filter((site) => site.component === component)
  if (sites.length === 0) return source
  const opening = SCRIPT_SETUP_OPENING.exec(source)
  if (!opening) {
    throw new Error(`chromeLabels: ${component} has no <script setup> to read the theme config from`)
  }
  let wired = source.replace(opening[0], `${opening[0]}${INJECTED_SETUP}`)
  for (const { key, needle, english, rewrite } of sites) {
    const found = occurrences(wired, needle)
    if (found !== 1) {
      throw new Error(
        `chromeLabels: ${component} holds ${JSON.stringify(needle)} ${found} times, not once — ` +
          `VitePress changed it, so its English "${english}" would be announced on Russian pages again. ` +
          'Re-read the component and update LABEL_SITES.',
      )
    }
    wired = wired.replace(needle, rewrite(`${THEME_BINDING}.chromeLabels?.${key} ?? '${english}'`))
  }
  return wired
}

/**
 * The Vite side: rewrites the five components as they load, before the Vue compiler sees them. In
 * a build, each of them must have been rewritten by the end — a component VitePress renamed or
 * stopped importing fails the build instead of quietly going back to English.
 */
export function chromeLabelsPlugin(): Plugin {
  const wired = new Set<string>()
  let building = false
  return {
    name: 'docs-chrome-labels',
    enforce: 'pre',
    configResolved(config) {
      building = config.command === 'build'
    },
    transform(source, id) {
      const component = THEME_COMPONENT.exec(id)?.[1]
      if (!component || !LABEL_SITES.some((site) => site.component === component)) return null
      wired.add(component)
      return { code: wireChromeLabels(component, source), map: null }
    },
    buildEnd(error) {
      if (!building || error) return
      const missed = [...new Set(LABEL_SITES.map((site) => site.component))].filter((name) => !wired.has(name))
      if (missed.length > 0) {
        throw new Error(`chromeLabels: never loaded ${missed.join(', ')}, so their labels were not wired`)
      }
    },
  }
}
