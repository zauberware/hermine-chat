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
  // White was a surface or a text in version 1, never the colour of an action.
  if (alpha === 0 || Math.min(red, green, blue) > 0.9) return undefined;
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

  const rgb = (factor: number, alpha = 1) =>
    `rgb(${channels.map((channel) => Math.round(channel * factor * 255)).join(" ")} / ${alpha})`;
  return {
    "--primary": rgb(1),
    // From here on #1c1c1c has the higher contrast.
    "--primary-foreground": luminance(channels) > 0.2 ? "#1c1c1c" : "#ffffff",
    "--primary-hover": rgb(0.8),
    "--primary-soft": rgb(1, 0.12),
    "--ring": rgb(1),
    "--ring-soft": rgb(1, 0.28),
  };
}
