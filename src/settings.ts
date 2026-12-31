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
  floatingButtonIcon?: "chat" | "logo" | "robot" | "image";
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
};

const ADOPTED: Record<keyof WidgetSettings, true> = {
  accountId: true,
  agentSlug: true,
  target: true,
  chatTitle: true,
  chatSubTitle: true,
  chatDescription: true,
  textInputPlaceholder: true,
  location: true,
  spacingTop: true,
  spacingBottom: true,
  spacingRight: true,
  floatingButtonIcon: true,
  floatingButtonWidth: true,
  floatingButtonHeight: true,
  floatingButtonTooltipText: true,
  floatingButtonTooltipShowOnMobile: true,
  withConversationManagement: true,
  fullScreenEnabled: true,
  shadow: true,
  privacyDisclaimerTtlHours: true,
  privacyActionsEnabled: true,
  teaserEnabled: true,
  teaserText: true,
  teaserSubText: true,
  theme: true,
};

/** Shown to visitors. Blank ones and what is no text at all count as not set. */
const TEXTS = [
  "chatTitle",
  "chatSubTitle",
  "chatDescription",
  "textInputPlaceholder",
  "floatingButtonTooltipText",
  "teaserText",
  "teaserSubText",
];

const isBlank = (value: unknown) =>
  typeof value !== "string" || value.trim() === "";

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
  fullScreenEnabled: true,
  shadow: "large",
  theme: "light",
};

/** `unused` names the keys without effect, of version 1 or misspelt. */
export function adoptSettings(given: ISettings) {
  const adopted: Record<string, unknown> = { ...DEFAULTS };
  const unused: string[] = [];
  for (const [key, value] of Object.entries(given)) {
    if (value === undefined || value === null || value === "") continue;
    if (TEXTS.includes(key) && isBlank(value)) continue;
    if (Object.hasOwn(ADOPTED, key)) adopted[key] = value;
    else if (!ACTION_COLOURS.some((colour) => colour === key)) unused.push(key);
  }
  return {
    settings: adopted as WidgetSettings,
    /** In the order in which they apply. */
    actionColours: ACTION_COLOURS.flatMap((key) => given[key] || []),
    unused,
  };
}
