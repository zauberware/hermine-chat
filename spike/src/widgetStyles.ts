import css from "./widget.css?inline";

/**
 * Browsers ignore @property inside a shadow root, so Tailwind's --tw-* variables
 * have no initial value there: borders, shadows, rings, gradients and moves are lost.
 * This writes the same initial values as a normal rule, in the lowest layer.
 * The minifier shortens 0px to 0, which is no length once it is used in calc().
 */
function setInitialValues(sheet: CSSStyleSheet) {
  const declarations = Array.from(sheet.cssRules)
    .filter((rule) => rule instanceof CSSPropertyRule)
    .map(({ name, syntax, initialValue }) => {
      const value = syntax.startsWith("<length") && initialValue === "0" ? "0px" : initialValue;
      return `${name}: ${value || "initial"};`;
    });
  sheet.insertRule(
    `@layer properties { *, ::before, ::after, ::backdrop { ${declarations.join(" ")} } }`,
    sheet.cssRules.length,
  );
}

export function createWidgetStyles({ initialValues }: { initialValues: boolean }) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  // Firefox before 128 knows no @property, Tailwind brings its own fallback for it.
  if (initialValues && "CSSPropertyRule" in window) setInitialValues(sheet);
  return sheet;
}
