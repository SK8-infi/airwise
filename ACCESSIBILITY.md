# Accessibility

AirWise targets **WCAG 2.2 Level AAA** wherever it applies. There is no audio, video, time limit
or sign-in, so the criteria for those do not apply.

## How it is checked

- **axe-core** with every WCAG 2.0–2.2 A, AA and AAA rule plus best practices runs on the real
  `index.html` before a plan exists, after a Gemini plan renders, and on a rule-written
  community plan ([ui-form](test/ui-form.test.js), [ui-plan](test/ui-plan.test.js), [ui-notices](test/ui-notices.test.js)): 0 violations.
- **Contrast arithmetic:** jsdom cannot render, so [contrast.test.js](test/contrast.test.js)
  reads the colour tokens from [tokens.css](public/css/tokens.css) and computes WCAG contrast for
  every pair the interface uses, in light and dark schemes.
- **Real browser:** axe AAA in a Chromium browser in light and dark schemes, from 320 px to
  1280 px wide, with no sideways scrolling, including on the deployed site.

## Perceivable

- Text contrast of at least **7:1** (1.4.6) and control edges, focus rings and AQI bars at
  least **3:1** (1.4.11), in both colour schemes, plus a `prefers-contrast: more` mode.
- Air quality is **never shown by colour alone** (1.4.1): every band is written in words, the
  scale marker sits beside the number, and the forecast chart is backed by a data table with
  row headers.
- AI-written text is tagged with the plan's language (`lang`), so screen readers pronounce
  Hindi or Spanish correctly (3.1.2); rule-written plans are tagged as English.
- The layout reflows at 320 px (1.4.10), at 200% text, and with increased text spacing.

## Operable

- Everything works with a keyboard, with a skip link and a 3 px focus ring.
- Every pointer target is at least **44 × 44 px** (2.5.5), including checklist labels, section
  links and calendar links.
- Motion runs only when the user has not asked for reduced motion; the loading spinner stops.
- Links say where they go: section links read "Routine section", and calendar links name the
  step and say they open in a new tab (2.4.9).
- The page title names the current plan (2.4.2), and focus moves to the plan when it is ready.

## Understandable

- Every field has a visible label and help text. Errors are explained inline, tied to their
  field with `aria-describedby`, and focus moves to the first problem (3.3.1, 3.3.3).
- Abbreviations (AI, AQI, PM2.5, CO₂, PDF) are marked up, and with µg/m³ and N95 masks are
  explained in a glossary on the page (3.1.3, 3.1.4).
- Gemini is asked for plain language a 12-year-old can follow (3.1.5).
- Replacing a plan can always be undone, and starting over asks first (3.3.6).
- How each impact figure was worked out is one click away, in plain sentences.

## Robust

Semantic landmarks and headings, native form controls, live regions for progress and errors,
`aria-busy` while a plan is made, and support for `prefers-color-scheme`, `prefers-contrast`,
`prefers-reduced-motion`, `forced-colors` and printing.
