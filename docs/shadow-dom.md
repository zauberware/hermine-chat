# Styles and overlays in the shadow root

The widget runs in pages we do not control, so it renders into a shadow root.
What that means for new code, tried in Chromium, Firefox and WebKit of
Playwright 1.66.1.

## Styles

- **Measures in px, never rem.** The page decides what a rem is. The scales in
  `src/styles/widget.css` are reset: a class such as `text-2xl` has no effect
  until its size is added there.
- **Colours only from the tokens** in the same file. The action colour of the
  customer replaces the `--hermine-primary` and `--hermine-ring` tokens. The dark
  colours of the design system are not in yet. With them, `dark:` needs a
  `@custom-variant`, otherwise it follows the system of the visitor and not the
  setting.
- **Variables of our own start with `--hermine-`.** A page that registers a
  variable with `@property` does so for the whole document, shadow roots
  included. With a name such as `--primary`, our value would not reach the
  elements. The class names have no prefix, `@theme inline` maps them.
- **Browsers ignore `@property` in a shadow root**, so Tailwind's `--tw-*`
  variables have no initial value. Borders, shadows, rings, gradients and moves
  along one axis disappear. `src/styles/widgetStyles.ts` writes the values as a
  normal rule. A page built with Tailwind 4 hides the problem, so test on a page
  without it.
- `:root` does not match in a shadow root, and a `*` rule of the page wins over
  `:host`. That is why the tokens sit on `.widget-root` and the theme is `inline`.
- Tailwind only looks for classes in `src/components`.
- `animate-in`, `fade-in-0` and the like come from the package `tw-animate-css`.
- Styles are constructed stylesheets and inline styles are set through the DOM.
  A `<style>` element fails on pages with a strict content security policy.

## Fonts

A font declared only in a shadow root is not loaded, so `src/styles/fonts.ts`
adds both to the document, under names of our own. They are handed over as bytes:
from a `data:` URL, a page without `font-src data:` refuses them. The files hold
Latin only, letters such as ł come from the system font.

## Menus, tooltips and dialogs

- Radix' menu and tooltip work when their portals get a container inside
  `.widget-root`. Without one they land in the page, without styles. Use
  `modal={false}` for menus.
- Use the browser's own `<dialog>` for confirmations. Radix' modal dialog locks
  the scrolling of the page, hides it from screen readers and adds a `<style>`
  that a strict policy refuses.
- A dialog opened from a menu item loses the focus when it closes, because the
  item is gone by then. The caller has to give it back.

## Tests

`tests/customerPage.ts` embeds the built file the way customers do, without a
server, and nothing leaves the test. `tests/hostile.css` is a page that styles
bare elements, `customerPolicy` the content security policy of a real customer.

The widget has no message field and no picture yet, `addFieldAndImage` in
`tests/widget.e2e.ts` puts a bare one of each into the shadow root. Replace them
with the real ones as soon as those exist.
