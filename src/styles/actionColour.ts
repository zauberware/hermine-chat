/**
 * The channels from 0 to 1 of any colour a page can write, also a name or var().
 * An unreadable one leaves the inherited colour, which has another notation.
 */
function readColour(colour: string, probe: HTMLElement) {
  probe.style.color = "";
  probe.style.color = `color-mix(in srgb, ${colour}, ${colour})`;
  const [, channels] =
    /^color\(srgb ([^)]+)\)$/.exec(getComputedStyle(probe).color) ?? [];
  if (!channels) return undefined;
  const [red, green, blue, alpha = 1] = channels.split(/[ /]+/).map(Number);
  // White and light grey were surfaces or text in version 1, not the colour of an action.
  if (alpha === 0 || Math.min(red, green, blue) > 0.85) return undefined;
  return [red, green, blue];
}

/** Relative luminance as in WCAG 2, the base of every contrast ratio. */
function luminance(channels: number[]) {
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The first colour that fits becomes the tokens for buttons, links and focus. */
export function actionColourTokens(colours: string[], shadow: ShadowRoot) {
  // Not inside .widget-root, whose own variables would answer for a var() of the page.
  const probe = shadow.appendChild(document.createElement("span"));
  const channels = colours
    .map((colour) => readColour(colour, probe))
    .find((found) => found);
  probe.remove();
  if (!channels) return {};

  const rgb = (values: number[], alpha = 1) =>
    `rgb(${values.map((value) => Math.round(value * 255)).join(" ")} / ${alpha})`;
  // From here on #1c1c1c has a higher contrast than white.
  const isLight = luminance(channels) > 0.2;
  return {
    "--primary": rgb(channels),
    "--primary-foreground": isLight ? "#1c1c1c" : "#ffffff",
    // Away from the foreground, so that it stays readable.
    "--primary-hover": rgb(
      channels.map((channel) => channel * 0.8 + (isLight ? 0.2 : 0)),
    ),
    "--primary-soft": rgb(channels, 0.12),
    "--ring": rgb(channels),
    "--ring-soft": rgb(channels, 0.28),
  };
}
