# Spike: Tailwind 4 in a shadow root, Radix overlays, bundle size

Throwaway code that answers three questions before the v2 scaffold is built.
Nothing here is part of v1 or its release build. Delete the folder with the
scaffold and take over what "For the scaffold" lists.

Checked on 2026-12-30 with Tailwind 4.3.5, Radix 1.10.1, React 19.3.1 and Vite
8.4.6, in Chromium, Firefox and WebKit as shipped with Playwright 1.66.1.

## Answers

1. **Tailwind 4 works in a shadow root, with one addition.** The plain CSS
   fallback is not needed.
2. **Radix menu, dialog and tooltip stay in the shadow root** when their portals
   get a container there. Radix' modal dialog still changes the host page, the
   browser's own `<dialog>` does not.
3. **One file is possible, but v1's 725 KB do not hold as a limit.** The smallest
   set that still reports errors has 765 KB before the widget's own code. A new
   limit has to be decided before CI can check one.

## Tailwind 4

Browsers ignore `@property` in a shadow root, so the `--tw-*` variables have no
initial value. Borders, shadows, rings, gradients and moves along one axis
disappear. `src/widgetStyles.ts` writes the same values as a normal rule. After that the
computed styles of all elements equal those without shadow DOM: closed, with the
menu and with the dialog open, light and dark, on a page with a 15px root font
size, `!important` rules on bare elements and Tailwind variables of its own.

- The minifier turns `initial-value: 0px` into `0`. Copied as it is, that breaks
  `calc()` and with it every ring.
- A host page built with Tailwind 4 registers the same properties for the whole
  document and hides the problem. Test on a page without Tailwind.
- `animate-in`, `fade-in-0` and the like come from `tw-animate-css`. The design
  system uses the classes without importing the package.
- The page can hide or move the host element itself (`div:empty { display: none }`,
  a `transform` on `body > div`). `:host { all: initial !important }` prevents it.
- `:root` does not match in a shadow root, and a `*` rule of the host page wins
  over `:host`. So the colours sit on a wrapper element, and the theme is `inline`:
  Tailwind writes `14px` into the rule instead of `var(--text-sm)`.

## Radix

Position, arrow keys, Escape, click outside, focus trap, scrolling
inside a dialog and touch (emulated, Chromium only) work.

| While open | Changes in the host page |
|---|---|
| Menu, `modal={false}` | two invisible focus guards (`<span>`) in `body` |
| Alert dialog | the guards, `aria-hidden` on everything else, `pointer-events: none` and scroll lock on `body`, a `<style>` in `head` |
| `<dialog>` with `showModal()` | none, but the page behind it still scrolls with the wheel |

- A policy without `'unsafe-inline'` for styles refuses that `<style>` and
  reports a violation. The dialog itself keeps working, and the wheel still does
  not scroll the page behind it.
- All of it is removed when the dialog closes.
- A dialog opened from a menu item loses the focus when it closes, because the item
  is gone by then. That holds for both dialogs, and for Radix without shadow DOM
  too. The caller has to give it back, see `src/Showcase.tsx`.
- The menu does not reopen when its button is clicked while it is still fading
  out (about 150 ms). Radix compares the trigger with `event.target`, which is the
  host element for listeners outside of the shadow root.

## Size

`npm run measure`, minified, one file unless noted. v1.0.23 has 725 KB, 221 KB with
gzip. The CDN sends it without compression (read on 2026-12-30), so the first column
is what visitors load today.

| Contents | KB | gzip |
|---|---|---|
| A: React 19 | 218 | 67 |
| B: A + button, menu, dialogs, tooltip | 372 | 115 |
| C: B + Tailwind CSS | 399 | 121 |
| D: C + sample page and two fonts (this spike) | 501 | 191 |
| E: D + ActionCable | 510 | 194 |
| F: E + react-markdown, remark-gfm | 675 | 243 |
| F + Sentry, errors only | 765 | 274 |
| F + i18next | 733 | 260 |
| F + i18next, Sentry errors only | 824 | 291 |
| F + i18next, Sentry with tracing and replay (all of v1) | 1026 | 355 |
| E + streamdown 1.6 instead of react-markdown | 15491 | 3870 |
| E + streamdown 2.8 instead of react-markdown | 1121 | 380 |

- streamdown 1.6, which the design system uses, also needs a second file (CSS).
- Vite leaves the whitespace in when it builds an ES library, which adds about a
  quarter. `rolldownOptions.output.minify: true` removes it.
- The widget's own code comes on top.
- The fonts are handed over as bytes. From a `data:` URL, as planned, a page
  without `font-src data:` refuses them.
- The fonts hold Latin only, as the design system's files do. Letters such as ł
  come from the system font.

## For the scaffold

- `src/widgetStyles.ts`, host rule, wrapper and px theme in `src/widget.css`, the font
  loading in `src/fonts.ts`, the container for overlays in `src/ui.tsx`.
- The comparison with a page without shadow DOM in `tests/spike.e2e.ts`.
- `<dialog>` for confirmations, Radix for menu and tooltip.
- `spike/` out of the package: the root `package.json` has no `files` list, so a
  tag on `v2` would publish the folder.
- react-markdown instead of streamdown.
- Sentry for errors only, and a small dictionary of our own instead of i18next.

Not checked: real devices, screen readers, a real customer page, browsers
older than the ones above.

## Run it

Node 24, in this folder. Set `PORT` if 4173 is taken.

```bash
npm ci
npm run show       # http://localhost:4173, ?initialValues=off shows the problem, ?theme=dark
npm run typecheck
npm run measure
npm test           # needs the browsers: npx playwright install --with-deps
```

The tests without installing browsers, after `npm run build`:

```bash
docker run --rm --init --ipc=host --ulimit core=0 -v "$PWD":/spike -w /spike \
  mcr.microsoft.com/playwright:v1.66.1-noble npx playwright test
```
