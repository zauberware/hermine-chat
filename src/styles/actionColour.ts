/**
 * The channels from 0 to 1 of any colour a page can write, also a name or var().
 * Unreadable ones leave the inherited colour, which has another notation.
 */
function readColour(colour: string, probe: HTMLElement) {
  probe.style.color = "";
  probe.style.color = `color-mix(in srgb, ${colour}, ${colour})`;
  const [, channels] =
    /^color\(srgb ([^)]+)\)$/.exec(getComputedStyle(probe).color) ?? [];
  if (!channels) return undefined;
  const [red, green, blue, alpha = 1] = channels.split(/[ /]+/).map(Number);
  return alpha > 0 ? [red, green, blue] : undefined;
}

/** The first readable colour becomes the tokens for buttons, links and focus. */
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
  const [red, green, blue] = channels;
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return {
    "--primary": rgb(1),
    "--primary-foreground": luminance > 0.6 ? "#1c1c1c" : "#ffffff",
    "--primary-hover": rgb(0.8),
    "--primary-soft": rgb(1, 0.12),
    "--ring": rgb(1),
    "--ring-soft": rgb(1, 0.28),
  };
}
