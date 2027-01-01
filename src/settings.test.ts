import { describe, expect, it } from "vitest";
import readme from "../README.md?raw";
import { adoptSettings, type ISettings } from "./settings";

const REQUIRED = { accountId: "account", agentSlug: "agent" };

// Every key of `ISettings`, those of v1.0.23 first, with a value a customer's page can hold.
const ADOPTED = {
  accountId: "account",
  agentSlug: "agent",
  target: "https://hermine.example",
  chatTitle: "Title",
  chatSubTitle: "Subtitle",
  chatDescription: "Description",
  textInputPlaceholder: "Placeholder",
  location: "center",
  spacingTop: "1px",
  spacingBottom: "2px",
  spacingRight: "3px",
  floatingButtonIcon: "logo",
  floatingButtonWidth: 80,
  floatingButtonHeight: "5rem",
  floatingButtonTooltipText: "Tooltip",
  floatingButtonTooltipShowOnMobile: false,
  withConversationManagement: true,
  fullScreenEnabled: false,
  shadow: "none",
  privacyDisclaimerTtlHours: 0,
  privacyActionsEnabled: false,
  teaserEnabled: true,
  teaserText: "Teaser",
  teaserSubText: "Teaser subtitle",
  // New in version 2.
  theme: "dark",
  language: "de",
} as const;

const ACTION_COLOURS = {
  buttonBackgroundColor: "red",
  floatingButtonBackgroundColor: "green",
  messageBackgroundColor: "blue",
  chatTitleColor: "navy",
};

const IGNORED = {
  aiMessageBackgroundColor: "red",
  aiMessageTextColor: "red",
  buttonColor: "red",
  chatBackgroundColor: "red",
  chatDescriptionColor: "red",
  chatSubTitleColor: "red",
  floatingButtonBorderColor: "red",
  floatingButtonIconColor: "red",
  fontFamily: "serif",
  messageColor: "red",
  messageTextColor: "red",
  teaserBackgroundColor: "red",
  teaserBorderColor: "red",
  teaserTextColor: "red",
  useCustomLogo: true,
};

// Does not compile if a key is missing above.
({ ...ADOPTED, ...ACTION_COLOURS, ...IGNORED }) satisfies Required<ISettings>;

const documentedUnder = (heading: string) =>
  readme.split(/^#+ /m).find((section) => section.startsWith(heading));

describe("settings of version 1", () => {
  it.each(Object.entries(ADOPTED))("adopts %s", (key, value) => {
    const { settings, unused } = adoptSettings({ ...REQUIRED, [key]: value });

    expect(settings).toHaveProperty(key, value);
    expect(unused).toEqual([]);
    expect(documentedUnder("Configuration Options")).toContain(`\`${key}\``);
  });

  it.each(Object.entries(ACTION_COLOURS))(
    "takes %s for the action colour",
    (key, value) => {
      const { actionColours, unused } = adoptSettings({
        ...REQUIRED,
        [key]: value,
      });

      expect(actionColours).toEqual([value]);
      expect(unused).toEqual([]);
      expect(documentedUnder("Colors")).toContain(`\`${key}\``);
    },
  );

  it.each(Object.entries(IGNORED))("ignores %s, documented", (key, value) => {
    const { settings, unused } = adoptSettings({ ...REQUIRED, [key]: value });

    expect(settings).toEqual(adoptSettings(REQUIRED).settings);
    expect(unused).toEqual([key]);
    expect(documentedUnder("Without effect")).toContain(`\`${key}\``);
  });
});

it("prefers the colour of the send button, then button, message and title", () => {
  const { actionColours } = adoptSettings({
    ...REQUIRED,
    chatTitleColor: "navy",
    messageBackgroundColor: "blue",
    floatingButtonBackgroundColor: "green",
    buttonBackgroundColor: "red",
  });

  expect(actionColours).toEqual(["red", "green", "blue", "navy"]);
});

it("names an unknown key and goes on without it", () => {
  const { settings, unused } = adoptSettings({
    ...REQUIRED,
    ["constructor" as string]: "x",
    ["chattitle" as string]: "Title",
  });

  expect(settings).toEqual(adoptSettings(REQUIRED).settings);
  expect(unused).toEqual(["constructor", "chattitle"]);
});

it("falls back to the default for an empty, undefined or unknown value", () => {
  const { settings, actionColours } = adoptSettings({
    ...REQUIRED,
    shadow: "huge" as never,
    target: undefined,
    location: "" as never,
    buttonBackgroundColor: "",
  });

  expect(settings.target).toBe("https://app.hermine.ai");
  expect(settings.location).toBe("bottom");
  expect(settings.shadow).toBe("large");
  expect(actionColours).toEqual([]);
});

it.each(["   ", 42, { de: "Titel" }])(
  "takes %j for no text at all",
  (chatTitle) => {
    const { settings } = adoptSettings({
      ...REQUIRED,
      chatTitle: chatTitle as string,
    });

    expect(settings).not.toHaveProperty("chatTitle");
  },
);
