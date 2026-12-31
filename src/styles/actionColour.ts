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

const contrast = (one: number[], other: number[]) => {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
};

/** WCAG AA asks for 4.5 for a text. A little more, because the channels are rounded. */
const READABLE = 4.55;

/** The colour itself if it can be read together with the other one, or a darker shade. */
const darkened = (channels: number[], other: number[]) => {
  let shade = channels;
  while (contrast(shade, other) < READABLE) {
    shade = shade.map((channel) => channel * 0.98);
  }
  return shade;
};

const WHITE = [1, 1, 1];
/** #1c1c1c, the text of the design. */
const INK = [28 / 255, 28 / 255, 28 / 255];
/** #f7f4ef, the darkest surface of the light theme. */
const MUTED = [247 / 255, 244 / 255, 239 / 255];

/** The first colour that fits becomes the tokens for buttons, links and focus. */
export function actionColourTokens(colours: string[], shadow: ShadowRoot) {
  const probe = shadow.appendChild(document.createElement("span"));
  const given = colours
    .map((colour) => readColour(colour, probe))
    .find((found) => found);
  probe.remove();
  if (!given) return {};

  const rgb = (values: number[], alpha = 1) =>
    `rgb(${values.map((value) => Math.round(value * 255)).join(" ")} / ${alpha})`;
  const isLight = contrast(given, INK) >= READABLE;
  // Some, for example a pure red, are too dark for ink and too light for white.
  const channels = isLight ? given : darkened(given, WHITE);
  return {
    "--hermine-primary": rgb(channels),
    "--hermine-primary-foreground": rgb(isLight ? INK : WHITE),
    // Away from the foreground, so that it stays readable.
    "--hermine-primary-hover": rgb(
      channels.map((channel) => channel * 0.8 + (isLight ? 0.2 : 0)),
    ),
    "--hermine-primary-on-light": rgb(darkened(given, MUTED)),
    "--hermine-primary-soft": rgb(channels, 0.12),
    "--hermine-ring": rgb(channels),
    "--hermine-ring-soft": rgb(channels, 0.28),
  };
}
