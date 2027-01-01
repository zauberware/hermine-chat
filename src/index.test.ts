import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HermineChat from "./index";
import { captureCrash } from "./utils/errorReporting";
import { language } from "./translations";

// jsdom reads none of the rules and has no fonts, the browser tests cover them.
vi.mock("./styles/widgetStyles", () => ({ createWidgetStyles: () => new CSSStyleSheet() }));
vi.mock("./styles/fonts", () => ({ loadFonts: vi.fn() }));
vi.mock("./utils/errorReporting", () => ({
  startErrorReporting: vi.fn(),
  captureCrash: vi.fn(),
  captureMessage: vi.fn(),
  reported: (promise: unknown) => promise,
}));

const settings = { accountId: "account", agentSlug: "agent" };
const widgets = () => document.querySelectorAll("#hermine-chat-container");
const root = () =>
  widgets()[0].shadowRoot!.querySelector<HTMLElement>(".widget-root")!;

let switchSystem: (dark: boolean) => void;

beforeEach(() => {
  const query = Object.assign(new EventTarget(), { matches: false });
  switchSystem = (dark) => {
    query.matches = dark;
    query.dispatchEvent(new Event("change"));
  };
  vi.stubGlobal("matchMedia", () => query);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("starts once, also when the page embeds it twice", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  HermineChat(settings);
  const first = widgets()[0];
  HermineChat({ ...settings, agentSlug: "other" });

  expect(Array.from(widgets())).toEqual([first]);
  expect(warn).toHaveBeenCalledOnce();
});

it("starts again on a page that has replaced its content, without the old one", async () => {
  HermineChat({ ...settings, theme: "auto" });
  const old = root();
  await vi.waitFor(() => expect(old.childElementCount).toBe(1));
  document.body.replaceChildren();
  HermineChat(settings);

  expect(widgets()).toHaveLength(1);
  expect(old.childElementCount).toBe(0);
  switchSystem(true);
  expect(old.classList.contains("dark")).toBe(false);
});

it("reports a crash itself, without an error in the page", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const onError = vi.fn();
  window.addEventListener("error", onError);
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url.endsWith("/new")
        ? { conversation_id: "1" }
        : { privacyDisclaimer: "", messages: ["secret", null] },
    ),
  );
  HermineChat(settings);
  await vi.waitFor(() => root().querySelector<HTMLElement>("button")!.click());
  await vi.waitFor(() => expect(captureCrash).toHaveBeenCalledOnce());
  window.removeEventListener("error", onError);

  expect(onError).not.toHaveBeenCalled();
  expect(root().querySelector("[role=dialog]")).not.toBeNull();
  expect(log.mock.calls).toEqual([["HermineChat: the chat has crashed.", "TypeError"]]);
});

it("asks for the colour of the account only if the page names none", async () => {
  const fetchMock = vi.fn(async () => Response.json({ privacyDisclaimer: "" }));
  vi.stubGlobal("fetch", fetchMock);
  // jsdom cannot mix colours.
  const styles = vi
    .spyOn(window, "getComputedStyle")
    .mockReturnValue({ color: "color(srgb 1 0 0)" } as CSSStyleDeclaration);
  const remove = HermineChat({ ...settings, buttonBackgroundColor: "red" });
  await vi.waitFor(() => expect(root().childElementCount).toBe(1));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fetchMock).not.toHaveBeenCalled();
  remove();
  styles.mockRestore();

  HermineChat(settings);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
});

it.each([
  ["en-US", "de", "de"],
  ["de-DE", "en", "en"],
  ["de-DE", "auto", "de"],
  ["en-US", undefined, "en"],
  ["en-US", "fr" as never, "en"],
] as const)("in a browser with %s and the setting %s speaks %s", (browser, setting, spoken) => {
  vi.spyOn(navigator, "language", "get").mockReturnValue(browser);
  HermineChat({ ...settings, language: setting });
  expect(language()).toBe(spoken);
});

it("can be removed by the page, and started again", async () => {
  const remove = HermineChat(settings);
  const old = root();
  await vi.waitFor(() => expect(old.childElementCount).toBe(1));
  remove();
  expect(widgets()).toHaveLength(0);
  expect(old.childElementCount).toBe(0);

  HermineChat(settings);
  remove();
  expect(widgets()).toHaveLength(1);
});

it("starts next to an empty element of the page with the same id", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  document.body.innerHTML = '<div id="hermine-chat-container"></div>';
  HermineChat(settings);
  HermineChat(settings);

  expect(widgets()).toHaveLength(2);
});

it.each([
  [undefined, false, false],
  ["light", false, false],
  ["dark", true, true],
  ["auto", false, true],
  ["mistake" as never, false, false],
] as const)(
  "with theme %s is dark: %s, on a dark system: %s",
  (theme, onLight, onDark) => {
    HermineChat({ ...settings, theme });
    expect(root().classList.contains("dark")).toBe(onLight);
    switchSystem(true);
    expect(root().classList.contains("dark")).toBe(onDark);
    switchSystem(false);
    expect(root().classList.contains("dark")).toBe(onLight);
  },
);
