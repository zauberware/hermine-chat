import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { removeLocalConversation } from "../api";
import { adoptSettings, type ISettings } from "../settings";
import { Widget } from "./Widget";

// Nothing leaves the test.
vi.mock("../utils/channels/conversation_channel", () => ({
  subscribeChannel: () => () => {},
}));

const IMAGE = "https://hermine.example/agent.png";
const LOADED = {
  messages: [],
  prompts: ["Wann ist offen?"],
  imageUrl: IMAGE,
  agentName: "Bürgerservice",
  subtitle: "Fragen zum Rathaus",
  privacyDisclaimer:
    "Es antwortet eine **KI**. [Mehr dazu](/datenschutz)",
};
/** The same key as in version 1, so that a consent from there still holds. */
const CONSENT = "hermine_chat_privacy_accepted";
const HOUR = 60 * 60 * 1000;

const answer = (id: string) => async (url: string) =>
  Response.json(
    url.endsWith("/new")
      ? { conversation_id: id, ownership_token: "token" }
      : LOADED,
  );

let fetchMock: ReturnType<typeof vi.fn>;

const show = (settings: Partial<ISettings> = {}) =>
  render(
    <Widget
      settings={
        adoptSettings({
          accountId: "account",
          agentSlug: "agent",
          target: "https://hermine.example",
          ...settings,
        }).settings
      }
    />,
  );

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const chat = () => screen.queryByRole("dialog");
const openLoaded = async (settings?: Partial<ISettings>) => {
  show(settings);
  click(settings?.chatTitle ?? "Chat");
  await screen.findByRole("dialog", {
    name: settings?.chatTitle ?? "Bürgerservice",
  });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(CONSENT, String(Date.now()));
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
  fetchMock = vi.fn(answer("1"));
  vi.stubGlobal("fetch", fetchMock);
  // A mouse.
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});
afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  // Also from the memory that stands in for the storage.
  removeLocalConversation("1");
  vi.unstubAllGlobals();
});

it("starts no conversation as long as nothing shows the agent", () => {
  show();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("shows the picture of the agent as soon as it is loaded", async () => {
  const { container } = show({ floatingButtonIcon: "image" });
  await vi.waitFor(() =>
    expect(container.querySelector("img")?.src).toBe(IMAGE),
  );
  // Until then, and for good if the page refuses the picture, the speech bubble.
  expect(container.querySelector("svg")).not.toBeNull();

  fireEvent.load(container.querySelector("img")!);
  expect(container.querySelector("svg")).toBeNull();
});

it.each([
  ["refuses the storage", () => vi.spyOn(window, "localStorage", "get")],
  ["has no room left in it", () => vi.spyOn(Storage.prototype, "setItem")],
])("goes on with the conversation where the browser %s", async (_, spy) => {
  (spy() as MockInstance).mockImplementation(() => {
    throw new DOMException("Denied");
  });
  const { container } = show({ floatingButtonIcon: "image" });
  await vi.waitFor(() =>
    expect(container.querySelector("img")?.src).toBe(IMAGE),
  );
  const [, { headers }] = fetchMock.mock.lastCall!;
  expect(headers.get("X-Conversation-Token")).toBe("token");
});

it("describes the button with the tooltip", () => {
  show({ floatingButtonTooltipText: "Fragen Sie uns" });
  const button = screen.getByRole("button", { name: "Chat" });

  expect(screen.getByRole("tooltip").textContent).toBe("Fragen Sie uns");
  expect(button.getAttribute("aria-describedby")).toBe(
    screen.getByRole("tooltip").id,
  );
});

it("has no tooltip without a text", () => {
  show();
  expect(screen.queryByRole("tooltip")).toBeNull();
});

it("opens the chat, moves the focus there and back to the button", async () => {
  await openLoaded();
  const launcher = screen.getByRole("button", { name: "Chat" });
  expect(launcher.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(chat());

  click("Chat schließen");
  expect(chat()).toBeNull();
  expect(launcher.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(launcher);
});

it("closes with Escape and with the button at the edge", async () => {
  await openLoaded();
  fireEvent.keyDown(chat()!, { key: "Escape" });
  expect(chat()).toBeNull();

  click("Chat");
  click("Chat");
  expect(chat()).toBeNull();
});

it("keeps what the visitor has written while the chat is closed", async () => {
  await openLoaded();
  const field = await screen.findByRole("textbox", { name: "Nachricht" });
  fireEvent.change(field, { target: { value: "Wann haben Sie" } });

  click("Chat schließen");
  click("Chat");
  expect(screen.getByDisplayValue("Wann haben Sie")).toBeTruthy();
});

it("asks for the consent before the first question, once", async () => {
  localStorage.removeItem(CONSENT);
  await openLoaded();
  const link = await screen.findByRole("link", { name: "Mehr dazu" });
  expect(link.getAttribute("target")).toBe("_blank");
  // The one of the page, not of hermine.ai.
  expect(link.getAttribute("href")).toBe("/datenschutz");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("button", { name: "Wann ist offen?" })).toBeNull();

  click("Akzeptieren und loslegen");
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
  expect(screen.getByRole("button", { name: "Wann ist offen?" })).toBeTruthy();
  expect(screen.queryByText("Mehr dazu")).toBeNull();

  cleanup();
  await openLoaded();
  expect(await screen.findByRole("textbox")).toBeTruthy();
});

it.each([
  ["given for good", undefined, String(Date.now() - 9999 * HOUR), true],
  ["given in the early version 1, for good", undefined, "true", true],
  ["given in the early version 1, with a limit", 24, "true", false],
  ["within its time", 24, String(Date.now() - 23 * HOUR), true],
  ["after its time", 24, String(Date.now() - 25 * HOUR), false],
  ["unreadable", undefined, "yes", false],
])("respects a consent as version 1 did: %s", async (_, ttl, stored, holds) => {
  localStorage.setItem(CONSENT, stored);
  await openLoaded({ privacyDisclaimerTtlHours: ttl });
  await screen.findByRole("log");
  expect(screen.queryByRole("textbox") !== null).toBe(holds);
});

it("asks at every opening with 0 hours and keeps what the visitor has written", async () => {
  await openLoaded({ privacyDisclaimerTtlHours: 0 });
  fireEvent.click(await screen.findByText("Akzeptieren und loslegen"));
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Wann haben Sie" },
  });

  click("Chat schließen");
  click("Chat");
  expect(screen.queryByRole("textbox")).toBeNull();
  click("Akzeptieren und loslegen");
  expect(screen.getByDisplayValue("Wann haben Sie")).toBeTruthy();
});

it("keeps what is typed in the chat from the shortcuts of the page", async () => {
  const shortcut = vi.fn();
  const events = ["keydown", "keypress", "keyup"];
  events.forEach((it) => document.body.addEventListener(it, shortcut));
  await openLoaded();
  const field = await screen.findByRole("textbox");
  fireEvent.keyDown(field, { key: "s" });
  fireEvent.keyPress(field, { key: "s", charCode: 115 });
  fireEvent.keyUp(field, { key: "s" });
  events.forEach((it) => document.body.removeEventListener(it, shortcut));
  expect(shortcut).not.toHaveBeenCalled();
});

it("leaves Escape to the input method while composing", async () => {
  await openLoaded();
  const field = await screen.findByRole("textbox");
  fireEvent.keyDown(field, { key: "Escape", isComposing: true });
  expect(chat()).not.toBeNull();
});

it("names the agent, unless the page has texts of its own", async () => {
  await openLoaded();
  expect(chat()!.textContent).toContain("Fragen zum Rathaus");
  cleanup();

  await openLoaded({ chatTitle: "Hilfe", chatSubTitle: "Rund um die Uhr" });
  expect(chat()!.textContent).toContain("Rund um die Uhr");
  expect(chat()!.textContent).not.toContain("Fragen zum Rathaus");
});

it("speaks English where the browser is not German", async () => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("fr");
  await openLoaded();
  expect(screen.getByRole("button", { name: "New conversation" })).toBeTruthy();
});

it("says that it loads, then that it failed, and tries again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
  show();
  click("Chat");
  expect(screen.getByText("Chat wird geladen …")).toBeTruthy();
  await screen.findByText("Der Chat konnte nicht geladen werden.");

  fetchMock.mockImplementation(answer("2"));
  screen.getByRole("button", { name: "Erneut versuchen" }).focus();
  click("Erneut versuchen");
  expect(screen.getByText("Chat wird geladen …")).toBeTruthy();
  // The button is gone. Outside of the chat, Escape would not close it any more.
  expect(document.activeElement).toBe(chat());
  await screen.findByRole("dialog", { name: "Bürgerservice" });
  expect(screen.queryByText("Der Chat konnte nicht geladen werden.")).toBeNull();
});

it("tries again on opening if the picture could not be loaded with the page", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  // As a wrapper of the page around fetch can write it.
  fetchMock.mockRejectedValue(new TypeError("Failed: /conversations/1"));
  show({ floatingButtonIcon: "image" });
  await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
  // The page can record its console.
  expect(String(vi.mocked(console.error).mock.calls)).not.toContain("/1");

  fetchMock.mockImplementation(answer("2"));
  click("Chat");
  await screen.findByRole("dialog", { name: "Bürgerservice" });
});

it("starts a new conversation and stays open", async () => {
  await openLoaded();
  await vi.waitFor(() =>
    expect(screen.queryByText("Chat wird geladen …")).toBeNull(),
  );
  fetchMock.mockClear();
  fetchMock.mockImplementation(answer("2"));
  click("Neue Unterhaltung");
  // A second click must not start another one.
  click("Neue Unterhaltung");
  expect(chat()!.textContent).toContain("Bürgerservice");

  await vi.waitFor(() =>
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://hermine.example/c/account/agent/new",
      "https://hermine.example/chat/conversations/2",
    ]),
  );
  expect(localStorage.getItem("hermine_conversation_ids")).toBe('["2"]');
});

it("keeps the last conversation until there is a new one", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem("hermine_conversation_ids", '["7"]');
  await openLoaded();
  await vi.waitFor(() => expect(screen.queryByText(/geladen/)).toBeNull());
  // As a wrapper of the page around fetch can do.
  fetchMock.mockImplementation(() => Promise.reject());
  click("Neue Unterhaltung");
  await screen.findByText("Der Chat konnte nicht geladen werden.");
  expect(localStorage.getItem("hermine_conversation_ids")).toBe('["7"]');

  // The next try is for a new one again, not for the last one.
  fetchMock.mockImplementation(answer("8"));
  click("Erneut versuchen");
  await vi.waitFor(() => expect(screen.queryByText(/geladen/)).toBeNull());
  expect(localStorage.getItem("hermine_conversation_ids")).toBe('["8"]');
});

it("goes on with the last conversation of the visitor", async () => {
  localStorage.setItem("hermine_conversation_ids", '["7"]');
  await openLoaded();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "https://hermine.example/chat/conversations/7",
  ]);
});

it("switches to the full screen and back", async () => {
  await openLoaded();
  click("Vollbild");
  click("Vollbild beenden");
  expect(screen.getByRole("button", { name: "Vollbild" })).toBeTruthy();
});

it("has no full screen where the page does not want it", async () => {
  await openLoaded({ fullScreenEnabled: false });
  expect(screen.queryByRole("button", { name: "Vollbild" })).toBeNull();
});

it("links the title to the conversation on hermine.ai on request", async () => {
  await openLoaded();
  expect(screen.queryByRole("link")).toBeNull();
  cleanup();

  await openLoaded({ withConversationManagement: true });
  const link = await screen.findByRole<HTMLAnchorElement>("link", {
    name: "Bürgerservice, Chat in neuem Tab öffnen",
  });
  expect(link.href).toBe(
    "https://hermine.example/c/account/agent?conversation_id=1",
  );
});

it("invites with a teaser that opens the chat", async () => {
  show({ teaserEnabled: true, teaserText: "Eine Frage?<br>Gern!" });
  expect(screen.getByText(/Eine Frage/).textContent).toBe("Eine Frage?\nGern!");
  fireEvent.click(screen.getByRole("button", { name: /Klicken Sie hier/ }));
  await screen.findByRole("dialog", { name: "Bürgerservice" });

  click("Chat schließen");
  expect(screen.queryByText(/Eine Frage/)).toBeNull();
});

it("puts the teaser away for this visit", () => {
  show({ teaserEnabled: true });
  click("Hinweis ausblenden");
  expect(screen.queryByText("Hallo!")).toBeNull();
  expect(chat()).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Chat" }),
  );
  cleanup();

  show({ teaserEnabled: true });
  expect(screen.queryByText("Hallo!")).toBeNull();
});

it("has no teaser on phones and unless the page wants one", () => {
  show();
  expect(screen.queryByText("Hallo!")).toBeNull();
  vi.stubGlobal("innerWidth", 480);
  show({ teaserEnabled: true });
  expect(screen.queryByText("Hallo!")).toBeNull();
});

it("shows the teaser where the browser refuses the storage", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("Denied", "SecurityError");
  });
  show({ teaserEnabled: true });
  expect(screen.getByText("Hallo!")).toBeTruthy();
});

it("opens and closes with elements of the page, also with later ones", () => {
  show();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<a class="hermine-chat-opener"><b>Fragen</b></a>
     <a class="hermine-chat-toggler">Chat an, Chat aus</a>`,
  );
  const opener = screen.getByText("Fragen");
  const toggler = screen.getByText("Chat an, Chat aus");

  fireEvent.click(opener);
  expect(chat()).not.toBeNull();
  fireEvent.click(opener);
  expect(chat()).not.toBeNull();
  fireEvent.click(toggler);
  expect(chat()).toBeNull();
  fireEvent.click(toggler);
  expect(chat()).not.toBeNull();
});

it("gives the focus back to the element of the page that opened the chat", () => {
  show();
  document.body.insertAdjacentHTML(
    "beforeend",
    '<button class="hermine-chat-opener">Fragen</button>',
  );
  const opener = screen.getByText("Fragen");
  opener.focus();
  fireEvent.click(opener);
  click("Chat schließen");
  expect(document.activeElement).toBe(opener);
});

it("leaves the focus where the visitor has gone on in the page", () => {
  show();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<button class="hermine-chat-opener">Fragen</button>
     <button class="hermine-chat-toggler">Chat an, Chat aus</button>`,
  );
  screen.getByText("Fragen").focus();
  fireEvent.click(screen.getByText("Fragen"));
  const toggler = screen.getByText("Chat an, Chat aus");
  toggler.focus();
  fireEvent.click(toggler);
  expect(chat()).toBeNull();
  expect(document.activeElement).toBe(toggler);
});

it("stays closed when the address has got the parameter in the meantime", () => {
  show();
  click("Chat");
  window.history.replaceState(null, "", "/agents?hermine_chat_open=true");
  click("Chat schließen");
  expect(chat()).toBeNull();
});

it.each([
  [
    "/shop?hermine_chat_open=true&email=visitor%40example.com#details",
    "/shop?email=visitor%40example.com#details",
  ],
  ["/shop?a=1%202&hermine_chat_open=true", "/shop?a=1%202"],
  ["/shop?preview&hermine_chat_open=1&$&=$1", "/shop?preview&$&=$1"],
  ["/?hermine_chat_open=true", "/"],
])("keeps the rest of the address when a link opens it: %s", (link, rest) => {
  const state = { router: "state of the page" };
  window.history.replaceState(state, "", link);
  show();

  expect(chat()).not.toBeNull();
  expect(window.location.href).toBe(window.location.origin + rest);
  expect(window.history.state).toEqual(state);
});

it("leaves the address alone when no link opens it", () => {
  window.history.replaceState(null, "", "/shop?a=1%202");
  const replaceState = vi.spyOn(window.history, "replaceState");
  show();

  expect(chat()).toBeNull();
  expect(replaceState).not.toHaveBeenCalled();
});
