# Docs design system

The docs share one design system with the product site (`antidrain_site`).
This file records what is copied, what deliberately differs, and why.

## Source of truth

`antidrain_site/src/styles/tokens.css` owns the palette and the scales.
`docs/.vitepress/theme/tokens.css` vendors it **verbatim** — the copied region
is byte-identical, and `npm run tokens:check` diffs it against the site (local
only; the site is not on the CI runner).

The rule from the site's own design doc still applies here: **never write a colour
literal outside the token files.** Take the base for a solid colour, `-dim` for
a tinted background, `-border` for a hairline, and compose any other alpha from
the triplet — `rgba(var(--color-danger-rgb), 0.14)`.

`vp-bridge.css` contains no colour literals at all; it only maps VitePress's
variables onto ours. `prose.css` contains none either.

## How the layers stack

Imported in this order from `theme/index.ts`:

| File | Role |
| --- | --- |
| `tokens.css` | the site's tokens verbatim — its Dark palette and its Light one — plus docs-only additions at the bottom |
| `light.css` | the site's Light palette, re-stated on `:root:not(.dark)` (§2) |
| `vp-bridge.css` | maps `--vp-*` onto `--color-*` — this is the whole restyle |
| `base.css` | root font-size, focus-visible, selection, scrollbars, reduced motion |
| `prose.css` | long-form typography, callouts, tables, cards, nav and sidebar detail |

`!important` appears in exactly one place in these files: the
`prefers-reduced-motion` blanket in `base.css`, which carries five of them
across `animation-*`, `transition-duration` and `scroll-behavior`. That one is
deliberate and correct. An accessibility override has to beat **every** author
rule, including VitePress's own component transitions, which it cannot outrank
on specificity alone — this is the same blanket the site ships, and the reason
it exists is that the GitBook stylesheet declared `transition: none` *without*
it against transitions that had it, so the sidebar, header and prev/next kept
animating for readers who had asked them not to.

Everywhere else, use specificity. The GitBook stylesheet this theme replaced
used `!important` 405 times in 1799 lines, because it was fighting a theme
instead of configuring one; the contrast is the point, and one accessibility
blanket does not blunt it.

## Deliberate deviations from the site

### 1. Root font-size is 19px on desktop, not 21px

The site sets `html { font-size: 21px }` at ≥1024px. It has a single content
column. Docs has three (sidebar, prose, outline), and 21px pushes the prose
measure past a comfortable line length while squeezing both rails. Docs keeps
the site's fluid mobile root verbatim and steps to **19px**.

Validate by screenshotting a site page and a docs page side by side at 1440px
and comparing text density — not by reasoning about the number.

### 2. The light theme is the site's, under VitePress's selector

Docs had a light theme before the site did, and derived its values here. That
ended with Variant C «Obsidian × Surgical Jade» (owner's decision, 28.11.2026):
the site now owns a Light palette, `:root[data-theme='light']` in its
`tokens.css`, and that block is vendored verbatim with the rest. **No light
value is chosen in this repository any more.**

The one thing that still differs is the selector. The site picks Light with
`data-theme='light'` on the root element; VitePress picks dark with a `.dark`
class and never sets the attribute, so the vendored block never matches here.
`light.css` therefore re-states it on `:root:not(.dark)` — every custom
property the site's Light rule declares, with the same value, and the same for
the Light rule inside the site's `@media (prefers-contrast: more)` and for the
forced-colours map, which `light.css` restates last. A name left
out would not fall back to a light value: it would keep the Dark one, or under
`prefers-contrast: more` the Dark high-contrast one, on a paper page. Shadows
are not re-stated, because the site's Light block does not move them: every
surface is flat in both themes.

`check:contrast` holds the copy (see "Checks" below), so re-vendoring a changed
Light palette fails the fast loop until `light.css` follows, and a value cannot
be hand-tuned in `light.css` without the site moving first.

Pointing VitePress at the attribute instead — setting `data-theme` alongside
`.dark` — would retire the copy, but it would also put the light theme under
the site's forced-colours remap, whose `:root, :root[data-theme]` selector is
written to reach Light, and `light.css`'s own forced-colours block (§8) would
become a copy of something that already applies. It would also need a pre-paint
script to avoid a flash of the dark palette. It is the next step, not a
one-line edit.

The CIE Lab derivation that produced the earlier light values — hold a\* and
b\*, move L\* — is the site's method for its own status steps and is no longer
run here; this file's history has the docs-side version.

### 3. Site roles docs used to declare, and one docs-only token

The site owns four roles that docs used to declare for itself, and declares
none of them any more: a docs-side declaration sits later in the cascade than
the vendored block and would override the site's value.

- `--color-accent-text` — the accent as copy. Use it for text and links, and
  `--color-accent` for fills, borders and active states. The site's jade,
  `#00d68f`, measures 1.91:1 on white, so its Light step is the forest
  `#00734d`: 5.66:1 on the light page, 4.90 on `bg-card-hover`.
- `--color-accent-text-hover` — the accent as copy, hovered. Docs derived this
  step itself while the site had no hovered accent copy; Variant C names it, so
  the docs-only value went. VitePress paints a hovered link with
  `--vp-c-brand-2`, and `vp-bridge.css` maps both that and
  `--vp-code-link-hover-color` onto it: `#4be8b4` in dark (12.81:1 on the
  page, 10.36 on `bg-card-hover`), `#00583a` in light (8.19 and 7.09). Its
  forced-colours mapping is the site's too.
- `--color-text-on-accent` — ink on an accent fill. Docs called this
  `--color-on-accent` until the site named it. Light's is `#ffffff`, 5.90:1 on
  the fill and 8.08 on the hover. It matters for more than contrast that
  `light.css` declares it: a token the light block does not override is one the
  forced-colours remap reaches — see §8.
- `--color-focus-ring` — the ring's colour, apart from its shape
  `--focus-ring`. `light.css` overrides the colour, never the shape, so the
  forced-colours block's `--focus-ring: 2px solid Highlight` applies in both
  themes.

The scrim behind the mobile sidebar and the search dialog is the site's
`--color-overlay-scrim`. Docs carried a `--color-scrim` of its own, a literal
built from the pre-V1 page colour, which was a second name for one role and
had no forced-colours mapping.

One colour token is docs-only. `--color-code-surface` is an alias rather
than a value: it resolves to the site's `--color-terminal-bg`, because docs is
full of code blocks and none of them is a transaction log. The colour decision
stays the site's in both themes — `#060709` in dark, a step below the page, and
the Light terminal step `#f2f4f7` in light, a step below the paper page — and
only the name is local. `light.css` used to give it a value of its own; it
follows the Light terminal step now without one.

### 4. Accent-filled controls carry an accent-text border

The header CTA and VitePress's brand button are filled with the site's CTA tokens —
`--color-cta-bg`, `--color-cta-hover`, `--color-cta-text` (Surgical Jade: `#00d68f` / `#2de0a5` on
`#052017` in Dark, `#006544` / `#005c3d` on `#ffffff` in Light) — not with `--color-accent`; the
site reads them for its own primary buttons. The border below is still `--color-accent-text`.

The border was added when the light accent fill only reached 3:1 against white
and its hover fill was lighter still: a `--color-accent-text` border kept the
control boundary at 3:1 at rest *and* on hover regardless of the fill. Variant
C's CTA fills clear that on their own — Light's `--color-cta-bg` (`#006544`) is
7.13:1 on the page while the retained `--color-accent-text` border (`#00734d`)
is 5.66:1, and in Dark both resolve to `#00d68f`. The border stays because it is
the boundary that does not depend on the fill: a palette that lightens the fill
again keeps its edge.

### 5. The brand mark is inverted in light mode

`antidrain-mark.png` is a pure-white alpha silhouette — the site only ever shows
it on a near-black page, so it was never a problem there. On a white docs
background it disappeared completely. Because the artwork is monochrome, a
plain `filter: invert(1)` produces an exact black mark with the alpha channel
intact, so there is no filter chain to tune and no second asset to keep in
sync. If the mark ever becomes multi-colour, this needs a real light-mode
asset instead.

Not ported: the site recolours the mark to accent on hover via `mask-image`. That
needs an overlay element VitePress's logo markup does not give us, and it is
decoration rather than a correctness issue.

### 6. VitePress's z-index scale is not mapped

The site's `--z-*` tokens describe a different component set, and VitePress's
ordering is load-bearing: `--vp-z-index-sidebar` is 60 on mobile so the drawer
covers the nav, but drops to 25 at ≥960px — below the nav's 30 — so the nav
title paints above the desktop sidebar. A flat mapping onto `--z-modal` hid the
logo and wordmark. Left to VitePress.

### 7. `--vp-layout-max-width` is not overridden

At ≥1440px `VPSidebar` computes its width as
`(100% - (layout-max-width - 64px)) / 2 + sidebar-width - 32px`. Raising the
value above the viewport makes the first term negative and silently shrinks the
sidebar — 1680px cost 120px of sidebar at exactly 1440px wide. VitePress's
1440px default keeps that term at zero or above.

### 8. One forced-colours rule of our own

The vendored block already carries the site's forced-colours work: it remaps the palette onto
system colours, and it repairs the "primary button loses its label" collision for a list of site
component classes. That second fix **cannot** reach this repository. Its selector list is
`.wa__btn--primary`, `.ac__withdraw` and friends, none of which exist here. The tokens on both halves of the collision (`--color-cta-bg`, `--color-cta-text`, and on
hover `--color-cta-hover`) are the site's own, but its repair is scoped by selector, not by token.
So `tokens.css` carries one docs-only rule below the deviation marker, for the one control in this
theme that reproduces the pattern.

The control is the header CTA, `.VPNavBarMenu .VPNavBarMenuLink` in `prose.css` — the workspace
link — built as `background: var(--color-cta-bg); color: var(--color-cta-text)` (hover
`--color-cta-hover`), with `--color-accent-text` retained as the border. In the **dark** theme the remap sends the fill to `CanvasText` and the ink to `Canvas`. `Canvas` is also the colour Chromium paints its backplate behind
every glyph, so the label is painted onto a plate of its own colour and vanishes, leaving a blank
pill. `getComputedStyle` reports `background: CanvasText; color: Canvas` throughout — 21:1 on
paper — so **only decoded pixels can see this**. Measured as distinct colours in the label's own
text-node crop: **3 (RU) and 2 (EN) while lost, 241 and 221 after the rule**, against 248–408 for
labels on the same page that were never filled. Those figures predate the V1 palette; the ink was
then `--color-bg-primary` under a docs-only name, and it mapped to the same `Canvas`.

Two places this deliberately differs from the site's version of the same fix, both because this
control is a bordered `<a href>` rather than a borderless `<button>`:

- **`LinkText`, not `CanvasText`.** The control is a link, and `LinkText` is what tells a
  forced-colours user so. It also leaves the light theme's rendering byte-identical.
- **No inset ring.** The site adds `outline: 2px solid CanvasText; outline-offset: -3px` because
  removing the fill leaves its buttons with no boundary at all. This control already carries
  `border: 1px solid var(--color-accent-text)`, which resolves to `CanvasText`, so the boundary
  survives on its own — and an `outline` here would outrank `:focus-visible`'s `Highlight` ring at
  the moment it is the only thing telling a keyboard user where they are.

Focus is **not** excluded from the rule, unlike the vendored ARIA-state rule above it: what the
rule sets is the colour pair that makes the label readable at all, and a focused control with no
label is the same defect. Since it sets no `outline`, the focus ring is untouched either way.
`:not([inert]):not([hidden])` is specificity padding and nothing else — the component's own
`:hover` rule is (0,3,0) and `tokens.css` loads *before* `prose.css`, so matching that specificity
would lose the tie on source order. Dropping the padding was verified to reproduce the defect.

Two measured facts worth not re-discovering:

- **The light theme gets the remap from `light.css`, not from the vendored block.** The remap's
  selector is `:root, :root[data-theme]`, but docs never sets `data-theme`, so here it matches as
  `:root` (0,1,0), and `light.css`'s resting Light rule on `:root:not(.dark)` (0,2,0) outranks it.
  Chromium and Gecko replace author colours themselves, so they showed a legible pair either way;
  WebKit matches the media query and adjusts nothing, so a reader in Light with High Contrast on kept
  the paper palette there. `light.css` therefore ends with its own
  `@media (forced-colors: active) { :root:not(.dark) { … } }` — the same system-colour map at the
  Light rule's specificity, later in source order — and `check:contrast` holds it to the vendored
  block value for value, in the order that makes it win (§2), and then reads the cascade itself: for each state of the
  document element (`.dark`, no class, and the site's `data-theme` values) every token the map sets has to resolve to the
  map's value, by specificity and then source order — which is what fails a vendored map whose `:root[data-theme]` half has
  been dropped, and a later sheet that re-declares a mapped token (`--self-test` carries both). With the map in force Light takes the
  same `CanvasText` fill and `Canvas` ink as Dark, which is the backplate collision, so the CTA repair
  above has to hold in both themes: it is (0,4,0), sets `background: Canvas; color: LinkText`
  and is not scoped to a theme, and `check:layout`'s forced-colours pass reads that control's label as
  decoded pixels in each theme.
- **Masked icons disappear in this mode, and no `color` rule can save them.** VitePress draws the
  external-link arrow as `background-color: currentColor` plus a `mask-image`, and forced colours
  rewrites every author `background-color` to `Canvas` regardless of what `currentColor` resolves
  to. Measured flat both with and without a `color` declaration aimed at it, so `tokens.css`
  carries none. Every masked icon in the theme is affected the same way — the search lens and the
  dialog's actions, the theme switch's sun and moon, every chevron, the flyout's dots and every
  external-link arrow, the CTA's included — and `prose.css` carries the repair for all of them
  ("masked glyphs in forced colours"): inside `@media (forced-colors: active)` the glyph takes
  `forced-color-adjust: none` and paints itself in a system ink, `CanvasText` for controls and
  `LinkText` for an external-link arrow (a link's ink, and the ink of the CTA's label). It lives
  in `prose.css`, not `tokens.css`, because the vendored region is held byte-identical to the
  site. `check:layout`'s forced-colours pass reads the computed fill of one glyph of each kind
  against the ink it should carry, so a glyph a VitePress upgrade adds is not covered until it is
  listed in `FORCED_COLORS_GLYPHS`.

`check:layout` protects the rule with a forced-colours pass — see `TESTING.md`.

### 9. The type faces are named but not shipped

The vendored stacks start with `'Golos Text Variable', 'Golos Text Fallback'` and `'Geist Mono
Variable'` (Variant C, 28.11.2026; they replaced Onest and JetBrains Mono). The site declares those
faces in its own `fonts.critical.css`, `fonts.css` and `fonts.mono.css`, which are not vendored, and
docs neither ships their font files nor loads them from the site: this repository declares no
`@font-face` for Golos Text or Geist Mono and links no file for either. That claim stops there —
VitePress's own default theme bundles Inter and declares its `@font-face` itself, so the absence is
of these two faces, not of every font in the built pages. `Golos Text Fallback` is the site's metric-adjusted `local()`
face, declared in the same sheets, so here it is an unknown family too. The stacks therefore fall
through to `system-ui` and `ui-monospace`. That is accepted (owner's decision, 18.11.2026, made for
the earlier faces; the site's Variant C token comment restates it for these), not an oversight to
repair by copying font files in. The social card is separate: `shoot-og-image.mjs` embeds
VitePress's bundled Inter so the image does not depend on installed fonts.

## Callouts

Callouts use the site's status-surface formula: 1px hairline in `-border`, fill in
`-dim`, mono uppercase title in `-text`. Three details are worth not
re-discovering:

- **Vertical padding is tighter than horizontal**, via
  `--plaque-padding-y` / `--plaque-padding-x`. A uniform `--spacing-sm` left
  the text floating: 21px above the title and 29px below the last line, because
  the block's padding stacked with the paragraph's own 8px bottom margin. First
  and last children now have their block margins zeroed so the padding is the
  only vertical space, which is what makes the block symmetric (13px/13px below
  1440px, 17px/17px from 1440px, measured on the V1 spacing scale). The landing page's "wallet at risk" bar is the
  same kind of plaque and shares the tokens — anything else tinted-and-bordered
  should too, rather than re-deriving the numbers.
- **Scoped to `:is(.vp-doc, .docs-landing)`** — the root landing is a
  `layout: page` route with no `.vp-doc` wrapper, so scoping to `.vp-doc` alone
  left its callout on VitePress's defaults and a different padding from every
  other callout on the site.
- **The title needs `p` in the selector.** VitePress zeroes
  `.vp-doc .custom-block p:first-child`, which outranks a class-only rule, so
  the title is styled as `.custom-block p.custom-block-title`.

Every callout must carry an explicit title. `::: danger` with no title renders
the literal English word "DANGER", which is wrong on a Russian page —
`check:parity` fails the build on it.

## Search is scoped per locale

VitePress builds **one local-search index per locale** and `VPLocalSearchBox`
only ever loads the current one. Two consequences:

- A Russian query never returns the English twin of a page, which is what we
  want.
- The root locale contains exactly one page — the language picker at `/` — so a
  search launched there can match nothing but itself and reports "No results"
  for any real query. It reads as broken search rather than as an empty scope.

`themeConfig.search` **cannot** be scoped per locale: VitePress enables local
search through a build-time global derived from the site-level key, so moving
it into the locale blocks disables search everywhere. The picker therefore
suppresses the search UI itself:

- the button is hidden by `.Layout:has(.docs-landing) .VPNavBarSearch` in
  `prose.css`;
- Ctrl/Cmd+K and `/` are swallowed by a capture-phase listener in
  `docs/index.md`, because VitePress binds those at the document level whether
  or not the button is visible.

Search is present and working on every real docs page. If the picker ever
grows into a searchable page, the fix is to make `/` part of a real locale
rather than to re-enable a control over a one-page index.

## The search dialog

VitePress's local-search dialog has states nothing else renders, and three of
them were below WCAG in the light theme before 18.11.2026:

- **The selected result is marked by its border alone** — VitePress paints no
  fill for it; `--vp-local-search-result-selected-bg` is only the end colour of
  the truncation gradient. The border was the translucent accent border at
  1.4:1, so `vp-bridge.css` maps it to `--color-accent-text`, the jade every
  accent boundary here uses: 5.90:1 on the light dialog, 9.91 on the dark one
  (Variant C; 5.15 and 10.90 when the fix landed).
- **Unselected excerpts were faded to `opacity: 50%`.** That is 2.46:1 on the
  light dialog, and no colour survives it — even black at 50% over white is
  3.95:1. `prose.css` restores full opacity and steps the excerpt back to
  `--color-text-muted` instead.
- **The `#` that marks a section result was faded to `opacity: 0.5`** in the
  accent: 2.11:1 in light, 3.57 in dark. Same remedy: full opacity, muted
  colour. The selected result keeps VitePress's own accent on it.

`check:contrast` cannot see an opacity, so `check:layout` opens the dialog in
both themes, runs a query and measures every text node in it composited through
every ancestor's background and opacity, plus the selected border and the
focused field's border at 3:1 on every side, against the pixel inside and the
pixel outside. A side counts only when it is drawn — a style other than `none`
or `hidden` and a width above zero — and the pass fails unless it actually
measured text in an unselected excerpt and a rendered selected result: counted
from what was measured, not from what the DOM holds. See `TESTING.md`.

## Accessibility rules carried over from the site

- Use `:focus-visible`, never bare `:focus`.
- Never build a focus ring from a low-alpha colour. `check-contrast.mjs` fails
  the build on `rgba(...)`, `-dim` or `-border` inside `--focus-ring`.
- Never remove an outline without an equally prominent replacement.
- 44×44 minimum touch targets under `@media (pointer: coarse)`, and below 960px whatever the
  pointer reports. That covers the nav's search launcher, the theme switch (the 40×22 track is
  drawn centred inside a 44×44 button), the language toggle, the social links, the search dialog's
  icon buttons and the code block's copy button — which is also shown without a hover there, with a
  gutter beside the code so it never covers a line.
- Every animation neutralised under `prefers-reduced-motion`, and the resting
  visual restated so nothing disappears. VitePress's theme switch writes its
  transitions with `!important`, so `base.css` names it in the blanket's selector
  list at a specificity that outranks them — the same five declarations.
- Control boundaries are 3:1 (WCAG 1.4.11): the theme switch's track takes
  `--color-border-control`, not the decorative hairline, and its knob carries a
  ring in the same token.

Two things about the ring are specific to this theme, and `base.css` carries the mechanism:

- **VitePress outranks a bare `:focus-visible` on every `<button>`** — its own
  `button:focus-visible` and `.DocSearch-Button:focus` draw the browser's `auto` ring. `base.css`
  restates the theme's ring for buttons on specificity, not on bundle order.
- **A control that touches the viewport's edge draws its ring inside itself**
  (`--focus-ring-offset: -4px` on that control) — the ones that fill the nav bar, and the local
  nav's "Menu" button: a ring outside them loses the side that is off the screen.

`check:layout`'s focus-ring pass Tabs through the header and fails on either — see `TESTING.md`.

## Checks

`npm run check:contrast` verifies every text/surface pair in both themes and
the focus-ring rule. It reads the values out of the CSS rather than duplicating
them, so editing a token and forgetting to re-check is a build failure. What it
reads is what the browser applies at rest: the `:root` and `:root:not(.dark)`
blocks of `tokens.css`, `light.css` and `vp-bridge.css` in import order, with
comments stripped (a `/*` inside a quoted string is text) and `@media` blocks
ignored, so neither a commented-out value nor the forced-colours remap can stand
in for the real one. The ring is read the way the `outline` shorthand is
parsed: every `var()` in `--focus-ring` substituted, width included, then at
most one width, one style and one colour. A second of any kind, a zero width, a
style of `none`, `hidden` or `auto`, or no colour of its own fails, because the
browser would draw no ring or one this check cannot measure. A colour is `#` and
six hex digits; a value it cannot parse — `4fdcc0` without its `#`, modern
space-separated `rgb()` — fails with the token's name, and never falls back to
the dark value. The inline-code surface may be opaque or a tint over the page,
and is measured as whichever it is. Beyond the surfaces it measures the states VitePress reads from the
bridge — link hover (`--vp-c-brand-2`), a link in inline code hovered, the ink
on the accent fill at rest and hovered, the brand button's CTA ink at rest, hovered
and pressed, the theme switch's border on each surface and its knob ring on the
track, each callout title on its own family's
`-dim` surface — a flat step measured as itself, or a tint over the page at
that family's alpha — and the selected search result's border. It is the
analogue of the site's `checkDesignTokens.mjs` and
`checkInteractionAffordances.mjs`.

It also holds `light.css` to the site (§2): every custom property in the
vendored `:root[data-theme='light']` rule, and in the Light rule inside its
`@media (prefers-contrast: more)`, and in the vendored forced-colours map, must
appear in `light.css`'s matching `:root:not(.dark)` rule with the same value —
compared by what wins in the file's source order, so a conditional rule written
above the resting rule it must follow fails — and `light.css` may not re-value
a site token the Light rule leaves alone. What counts as a site token is read
from the vendored region alone, so a docs-only name below the deviation marker
may still take a light value.
