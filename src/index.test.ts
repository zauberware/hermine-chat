import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HermineChat from "./index";

// jsdom reads none of the rules and has no fonts, the browser tests cover them.
vi.mock("./styles/widgetStyles", () => ({ createWidgetStyles: () => new CSSStyleSheet() }));
vi.mock("./styles/fonts", () => ({ loadFonts: vi.fn() }));
vi.mock("./utils/errorReporting", () => ({ startErrorReporting: vi.fn() }));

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
  vi.useRealTimers();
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

it("ends when the page takes it away, but not when the page only moves it", async () => {
  vi.useFakeTimers();
  HermineChat({ ...settings, theme: "auto" });
  const [host] = widgets();
  const old = root();
  await vi.advanceTimersByTimeAsync(100);
  const place = document.body.appendChild(document.createElement("main"));
  host.remove();
  await vi.advanceTimersByTimeAsync(100);
  place.append(host);
  await vi.advanceTimersByTimeAsync(5000);
  expect(old.childElementCount).toBe(1);

  // Not the widget itself but what it is in now.
  place.remove();
  await vi.advanceTimersByTimeAsync(5000);
  expect(old.childElementCount).toBe(0);
  // What is left of it is in nobody's way.
  document.body.append(place);
  HermineChat(settings);
  expect(root()).not.toBe(old);
});

it("can be removed by the page, and started again", async () => {
  const remove = HermineChat(settings);
  const old = root();
  await vi.waitFor(() => expect(old.childElementCount).toBe(1));
  remove!();
  expect(widgets()).toHaveLength(0);
  expect(old.childElementCount).toBe(0);

  HermineChat(settings);
  remove!();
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
