# Styles and overlays in the shadow root

The widget runs in pages we do not control, so it renders into a shadow root.
What that means for new code, tried in Chromium, Firefox and WebKit of
Playwright 1.66.1.

## Styles

- **Measures in px, never rem.** The page decides what a rem is. The scales in
  `src/styles/widget.css` are reset: a class such as `text-2xl` has no effect
  until its size is added there.
- **Colours only from the tokens** in the same file. The action colour of the
  customer replaces the `--hermine-primary` and `--hermine-ring` tokens, light
  and dark. As a text or an icon on a surface it is `primary-text`, never `primary`, which can
  be too light to read. The class `dark` on `.widget-root` changes the values of the tokens,
  so components need no `dark:`. It would follow the system of the visitor and
  not the setting `theme`.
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

- `src/components/Dialog.tsx` is the browser's own `<dialog>`. Radix' modal dialog
  locks the scrolling of the page, hides it from screen readers and adds a
  `<style>` that a strict policy refuses.
- The chat is not modal, except where it covers the screen: `aria-modal`, and Tab stays inside.
  It does not make the page `inert`, that would change the page, and a cookie banner above the
  widget has to stay usable.
- What scrolls inside of a text is a `ScrollBox`, or a keyboard cannot move it in Safari.
- The browser gives the focus back to what had it before the dialog. A menu item
  is gone by then, so focus the button of the menu first, as
  `src/components/PrivacyMenu.tsx` does.
- That menu is a button with a list of buttons, without a package. Radix' menu
  would add about 110 KB (39 KB with gzip). It works too, as its tooltip does, when
  the portal gets a container inside `.widget-root` and `modal={false}` is set.

## Screen readers

- The messages are silent (`aria-live="off"`), or every piece of an answer would be read out.
  `src/components/Announcer.tsx` says each step and the complete answer in a line that nobody
  sees. Texts in the messages are there twice for a moment: tests look in `log(page)`.
- A `role="status"` has to be there, empty, before its text comes.
- What is `sr-only` is `absolute`, so its parent in a scrolling box needs `relative`.

## Tests

`tests/customerPage.ts` embeds the built file the way customers do, without a
server, and nothing leaves the test. `tests/hostile.css` is a page that styles
bare elements, `customerPolicy` the content security policy of a real customer.
`tests/hermine.ts` stands in for the server. `tests/accessibility.e2e.ts` runs axe over the
states of the widget, so add a new view there.
