export type WidgetSettings = {
  accountId: string;
  agentSlug: string;
  /** Address of the hermine.ai application. */
  target: string;
  chatTitle?: string;
  chatSubTitle?: string;
  chatDescription?: string;
  textInputPlaceholder?: string;
  location: "top" | "center" | "bottom";
  /** A number is a size in px, here and below. */
  spacingTop?: number | string;
  spacingBottom?: number | string;
  spacingRight?: number | string;
  floatingButtonIcon: "chat" | "logo" | "robot" | "image";
  floatingButtonWidth?: number | string;
  floatingButtonHeight?: number | string;
  floatingButtonTooltipText?: string;
  /** false hides the tooltip on touch devices. */
  floatingButtonTooltipShowOnMobile?: boolean;
  withConversationManagement?: boolean;
  fullScreenEnabled: boolean;
  shadow: "none" | "small" | "large";
  /** How long the consent holds. Not set: for good, 0: ask every time. */
  privacyDisclaimerTtlHours?: number;
  /** false hides copying the chat id, the data export and the deletion. */
  privacyActionsEnabled?: boolean;
  teaserEnabled?: boolean;
  teaserText?: string;
  teaserSubText?: string;
  /** auto follows the system of the visitor. */
  theme: "light" | "dark" | "auto";
  /** auto follows the browser of the visitor. */
  language: "de" | "en" | "auto";
};

const any = () => true;
/** Shown to visitors, so a blank one or what is no text counts as not set. */
const text = (value: unknown) =>
  typeof value === "string" && value.trim() !== "";
const oneOf =
  (...values: string[]) =>
  (value: unknown) =>
    values.includes(value as string);

/** What a value has to be. Without a fitting one, the default applies. */
const ADOPTED: Record<keyof WidgetSettings, (value: unknown) => boolean> = {
  accountId: any,
  agentSlug: any,
  target: any,
  chatTitle: text,
  chatSubTitle: text,
  chatDescription: text,
  textInputPlaceholder: text,
  location: oneOf("top", "center", "bottom"),
  spacingTop: any,
  spacingBottom: any,
  spacingRight: any,
  floatingButtonIcon: oneOf("chat", "logo", "robot", "image"),
  floatingButtonWidth: any,
  floatingButtonHeight: any,
  floatingButtonTooltipText: text,
  floatingButtonTooltipShowOnMobile: any,
  withConversationManagement: any,
  fullScreenEnabled: any,
  shadow: oneOf("none", "small", "large"),
  privacyDisclaimerTtlHours: any,
  privacyActionsEnabled: any,
  teaserEnabled: any,
  teaserText: text,
  teaserSubText: text,
  theme: oneOf("light", "dark", "auto"),
  language: oneOf("de", "en", "auto"),
};

/** Colours of version 1 that stand for the one of version 2, the first one wins. */
const ACTION_COLOURS = [
  "buttonBackgroundColor",
  "floatingButtonBackgroundColor",
  "messageBackgroundColor",
  "chatTitleColor",
] as const;

/** Settings of version 1 without effect. Still allowed, so that existing code compiles. */
type Ignored = {
  aiMessageBackgroundColor?: string;
  aiMessageTextColor?: string;
  buttonColor?: string;
  chatBackgroundColor?: string;
  chatDescriptionColor?: string;
  chatSubTitleColor?: string;
  floatingButtonBorderColor?: string;
  floatingButtonIconColor?: string;
  fontFamily?: string;
  messageColor?: string;
  messageTextColor?: string;
  teaserBackgroundColor?: string;
  teaserBorderColor?: string;
  teaserTextColor?: string;
  useCustomLogo?: boolean;
};

/** What a page hands to `HermineChat()`. The README describes each key. */
export type ISettings = Partial<WidgetSettings> &
  Pick<WidgetSettings, "accountId" | "agentSlug"> &
  Partial<Record<(typeof ACTION_COLOURS)[number], string>> &
  Ignored;

const DEFAULTS: Partial<WidgetSettings> = {
  target: "https://app.hermine.ai",
  location: "bottom",
  floatingButtonIcon: "chat",
  fullScreenEnabled: true,
  shadow: "large",
  theme: "light",
  language: "auto",
};

/** `unused` names the keys without effect, of version 1 or misspelt. */
export function adoptSettings(given: ISettings) {
  const adopted: Record<string, unknown> = { ...DEFAULTS };
  const unused: string[] = [];
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined || value === null || value === "") continue;
    if (Object.hasOwn(ADOPTED, key)) {
      if (ADOPTED[key as keyof WidgetSettings](value)) adopted[key] = value;
    } else if (!ACTION_COLOURS.some((colour) => colour === key)) unused.push(key);
  }
  return {
    settings: adopted as WidgetSettings,
    /** In the order in which they apply. */
    actionColours: ACTION_COLOURS.flatMap((key) => given[key] || []),
    unused,
  };
}
