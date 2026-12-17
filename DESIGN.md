# Public website and portals — "The Prospectus"

This document records the design direction for the public-facing site and the
authenticated ERP portals (admin, accounts, teacher, student, result
publication). The two surfaces share one visual language: the public site uses
the `.public-site` token scope, and the signed-in experience uses the parallel
`.erp` token scope so the same paper, pine and brass palette carries through
without touching business logic.

## Direction

The public site is treated as a printed school prospectus rather than a
generic SaaS landing page. The internal portals extend the same prospectus into
an editorial working desk: warm paper, serif section headlines, quiet rules and
data-first tables.

- **Paper and ink.** Warm paper surfaces, deep pine-green ink, one restrained
  brass accent. No gradients, no glassmorphism, no glowing cards.
- **Editorial structure.** A folio index (`01`, `02`, …) with a brass rule
  opens each section, followed by a serif headline and a single paragraph of
  body copy.
- **Two typefaces.** Fraunces for display headings, Instrument Sans for
  everything else. Headings are sentence case, never all-caps marketing lines.
- **Quiet motion.** One easing curve
  (`cubic-bezier(0.22, 1, 0.36, 1)`) and one short rise animation. Motion is
  disabled under `prefers-reduced-motion`.
- **Honest content.** The site renders only what the school office has
  published through the existing admin screens. Missing data produces a
  labelled empty state, never invented statistics, staff, affiliations or
  facilities.

## Tokens

Public design tokens live in `frontend/src/index.css` under `.public-site`; the
authenticated ERP has a separate `.erp` scope (documented below) so the two
surfaces do not overwrite each other's variables:

| Token | Role |
| --- | --- |
| `--paper`, `--paper-raised`, `--paper-deep` | page, card, and inset surfaces |
| `--ink`, `--ink-soft`, `--ink-muted` | primary, body, and secondary text |
| `--rule` | hairline borders |
| `--pine`, `--pine-deep`, `--on-pine` | primary actions and the inverse enquiry band |
| `--brass`, `--brass-ink` | folio rules, numerals, and accent actions |
| `--positive`, `--negative` | form feedback |

Spacing follows a 4px base. Radii are limited to 8, 12 and 16px.

## Themes

Four visitor themes were requested and are preserved as token variants on
`.public-site`:

| Class | Intent |
| --- | --- |
| `theme-classic` | default warm paper / pine |
| `theme-minimal` | cooler, near-white paper |
| `theme-premium` | deeper ivory with a darker pine |
| `theme-nature` | green-tinted paper and a softer brass |

The theme control lives in the footer, not the navigation, and only swaps
custom properties. Layout, type sizes and contrast ratios are identical in
all four themes.

## Scope used by the site

- `src/components/public/PublicLayout.jsx` — sticky header, navigation,
  mobile menu, footer, theme switch.
- `src/components/public/PublicUI.jsx` — folio rule, page hero, section
  heading, empty state, notice row.
- `src/pages/LandingPage.jsx` and `src/pages/public/*.jsx` — the eight public
  screens.
- Data comes from the existing read-only endpoints: `/public`,
  `/public-content`, `/public/announcements`. The admission enquiry posts to
  the existing `/public/admissions` endpoint. No new APIs were added.

## Known constraints

- The backend exposes `/public/admissions` but no `/public/contact` endpoint.
  The contact page therefore shows the published phone, email and address,
  offers a `mailto:` link, and points admission questions at the working
  enquiry form instead of presenting a form that cannot submit.
- Public pages render data only when the school office has published it. When
  `publicProfilePublished` is false the API blanks the extended profile, and
  every page shows its empty state rather than placeholder facts.
- The admission enquiry stays on `/admissions` only; the homepage links to it
  to keep the landing page compact.

## Internal portals

The signed-in portals use a second, parallel token scope called `.erp` in
`src/index.css`. It is intentionally scoped so `.public-site` and legacy global
classes (`.btn-primary`, `.card`, `.input-field`) keep working.

| Token | Role |
| --- | --- |
| `--e-paper`, `--e-surface`, `--e-surface-2`, `--e-surface-3` | page, card, inset and hover surfaces |
| `--e-ink`, `--e-ink-soft`, `--e-ink-muted` | headings, body and secondary text |
| `--e-rule`, `--e-rule-strong` | hairlines and stronger dividers |
| `--e-pine`, `--e-pine-deep`, `--e-pine-soft`, `--e-on-pine` | primary actions and selected states |
| `--e-brass`, `--e-brass-ink`, `--e-brass-soft` | folio numerals, active rules and quiet accents |
| `--e-positive`, `--e-negative`, `--e-warning`, `--e-info` (+ `-soft`) | status tones |
| `--e-ease` | shared easing curve |

Light and dark variants are defined on the same scope. The existing
`ThemeToggle` and `portal_theme` preference still drive the `dark` class, so
users keep their chosen appearance.

### Portal shell

- `src/App.jsx` — `PortalLayout` wraps every signed-in route in `.erp`, with a
  sticky `erp-topbar`, a role-aware sidebar and an `erp-main` content column.
- `src/components/Sidebar.jsx` — grouped navigation per portal, brass active
  rule, mobile drawer and a return-to-administration link for super admins.
- `src/components/Navbar.jsx` — real school name from settings, portal chip and
  switcher, user initials and sign-out.
- `src/components/erp/portalRoutes.js` — maps a pathname to its portal so the
  chip and sidebar always match the page being viewed.
- `src/components/erp/ErpUI.jsx` — `PageHeader`, `Card`, `CardHeader`,
  `StatCard`, `EmptyState`, `InlineError`, `InlineNote`, `Spinner`, `Badge`,
  `dataTone` and `FolioRule`.

### Coverage and constraints

- Common Tailwind utilities inside `.erp` are remapped to the tokens above
  (surfaces, slate text, indigo/brand actions, status colours, borders, radii,
  shadows, native controls). This lets existing management screens inherit the
  system without rewriting their handlers, filters or tables.
- Dashboards for admin, accounts, teacher and student were rebuilt on the
  primitives; shared dialogs, badges, spinners, the theme toggle and the marksheet
  modal were restyled. Routes, API calls, permissions and fee calculations are
  unchanged.
- Tables scroll horizontally on narrow screens, filter bars wrap, and the
  sidebar becomes a drawer below the `lg` breakpoint. Focus styles and reduced
  motion follow the public site's rules.
- Data shown in the portals still comes from the same endpoints. Empty states
  are labelled; no placeholder statistics are injected.

## Credits

The design methodology — editorial layout, token discipline, restrained
accent, honest copy — is adapted from **Unslop** by Damir Sokolovsky
([github.com/heydamir/unslop](https://github.com/heydamir/unslop)), licensed
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

No third-party visual assets were copied. Typography is loaded from Google
Fonts (Fraunces, Instrument Sans); icons come from lucide-react.
