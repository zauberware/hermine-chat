import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { adoptSettings, type ISettings } from "../settings";
import { subscribeChannel } from "../utils/channels/conversation_channel";
import { storage } from "../utils/storage";
import { message } from "./chatTestKit";
import { Widget } from "./Widget";

// Nothing leaves the test.
vi.mock("../utils/channels/conversation_channel", () => ({
  subscribeChannel: vi.fn(() => disconnect),
}));
const disconnect = vi.fn();

const IMAGE = "https://hermine.example/agent.png";
const AGENT = {
  prompts: ["Wann ist offen?"],
  imageUrl: IMAGE,
  agentName: "Bürgerservice",
  subtitle: "Fragen zum Rathaus",
  welcomeMessage: "Willkommen im **Rathaus**.",
  privacyDisclaimer:
    "Es antwortet eine **KI**. [Mehr dazu](/datenschutz)",
};
const CONSENT = "hermine_chat_consent:account/agent";
const given = (at = Date.now(), notice = AGENT.privacyDisclaimer) =>
  JSON.stringify({ at, notice });
const CONVERSATION = "hermine_chat_conversation:account/agent";
const storedId = () => JSON.parse(localStorage.getItem(CONVERSATION)!).id;
const HOUR = 60 * 60 * 1000;

const answer = (id: string) => async (url: string) =>
  Response.json(
    url.endsWith("/new")
      ? { conversation_id: id, ownership_token: "token" }
      : url.endsWith("/chat/agent")
        ? AGENT
        : { messages: [] },
  );

let fetchMock: ReturnType<typeof vi.fn>;

const show = (settings: Partial<ISettings> = {}, onColour?: (colour: string) => void) =>
  render(
    <Widget
      onColour={onColour}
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
const withdrawElsewhere = () =>
  fireEvent(window, new StorageEvent("storage", { key: CONSENT, newValue: null }));
const chat = () => screen.queryByRole("dialog");
const openLoaded = async (settings?: Partial<ISettings>) => {
  show(settings);
  click(settings?.chatTitle ?? "Chat");
  await screen.findByRole("dialog", {
    name: settings?.chatTitle ?? "Bürgerservice",
  });
};

const requested = () =>
  fetchMock.mock.calls.map(([url]) => url.replace("https://hermine.example", ""));

beforeEach(() => {
  vi.mocked(subscribeChannel).mockClear();
  disconnect.mockClear();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(CONSENT, given());
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
  fetchMock = vi.fn(answer("1"));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  // Also from the memory that stands in for the storage.
  storage.removeItem(CONVERSATION);
  storage.removeItem(CONSENT);
  vi.unstubAllGlobals();
});

it("starts no conversation as long as nothing shows the agent", () => {
  show();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("starts no conversation and no connection before the consent", async () => {
  localStorage.removeItem(CONSENT);
  show({ teaserEnabled: true, floatingButtonIcon: "image" });
  await vi.waitFor(() => expect(requested()).toEqual(["/chat/agent"]));
  click("Chat");
  await screen.findByRole("dialog", { name: "Bürgerservice" });
  expect(screen.getByText("Rathaus")).toBeTruthy();
  // Nothing to export or to delete.
  expect(screen.queryByRole("button", { name: "Datenschutz" })).toBeNull();
  await act(async () => {});
  expect(requested()).toEqual(["/chat/agent"]);
  expect(subscribeChannel).not.toHaveBeenCalled();

  click("Akzeptieren und loslegen");
  // Impatient visitors.
  click("Chat wird geladen …");
  await screen.findByRole("textbox");
  expect(requested()).toEqual([
    "/chat/agent",
    "/c/account/agent/new",
    "/chat/conversations/1",
  ]);
  expect(subscribeChannel).toHaveBeenCalledOnce();
});

it("starts the conversation when the chat is opened if there is no notice", async () => {
  localStorage.removeItem(CONSENT);
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/chat/agent")
      ? Response.json({ ...AGENT, privacyDisclaimer: " " })
      : answer("1")(url),
  );
  show({ floatingButtonIcon: "image" });
  await screen.findByRole("button", { name: "Chat" });
  await act(async () => {});
  expect(requested()).toEqual(["/chat/agent"]);
  click("Chat");
  await screen.findByRole("textbox");
  expect(requested()).toContain("/c/account/agent/new");
});

it("lets visitors delete the last conversation without agreeing again, and loads nothing of it", async () => {
  localStorage.removeItem(CONSENT);
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  await openLoaded();
  click("Datenschutz");
  click("Chat endgültig löschen");
  await act(async () => click("Endgültig löschen"));
  expect(screen.getByText("Ihr Chat wurde endgültig gelöscht.")).toBeTruthy();
  expect(requested()).toEqual(["/chat/agent", "/chat/conversations/7"]);
  expect(deletions()).toHaveLength(1);
  expect(localStorage.getItem(CONVERSATION)).toBe("{}");
  expect(screen.queryByRole("button", { name: "Datenschutz" })).toBeNull();
  expect(document.activeElement).toBe(chat());
});

it("shows an agent without example questions and a chat without messages", async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/chat/agent")
      ? Response.json({ ...AGENT, prompts: undefined })
      : url.endsWith("/new")
        ? answer("1")(url)
        : Response.json({}),
  );
  await openLoaded();
  expect(await screen.findByRole("textbox")).toBeTruthy();
});

it("keeps the messages when the server sends none later on", async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/chat/conversations/1")
      ? Response.json({ messages: [message({ result: "Guten Tag" })] })
      : answer("1")(url),
  );
  await openLoaded();
  await screen.findByText("Guten Tag");
  // Only after the message is on the screen.
  await vi.waitFor(() => expect(subscribeChannel).toHaveBeenCalled());
  fetchMock.mockImplementation(async () => Response.json({}));
  await act(async () => vi.mocked(subscribeChannel).mock.lastCall![2].connected());
  expect(screen.getByText("Guten Tag")).toBeTruthy();
});

it("keeps the button when the chat crashes, says so and loads it again on request", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Nothing that the widget expects.
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/chat/conversations/1")
      ? Response.json({ messages: [null] })
      : answer("1")(url),
  );
  await openLoaded();
  expect(await screen.findByText(/Im Chat ist ein Fehler aufgetreten/)).toBeTruthy();
  expect(document.activeElement).toBe(chat());
  click("Chat schließen");
  expect(chat()).toBeNull();
  click("Chat");

  fetchMock.mockImplementation(answer("1"));
  click("Erneut versuchen");
  expect(document.activeElement).toBe(chat());
  expect(await screen.findByRole("textbox")).toBeTruthy();
  expect(screen.queryByText(/Im Chat ist ein Fehler aufgetreten/)).toBeNull();
});

it("asks for the colour of the account with the page if the code names none", async () => {
  fetchMock.mockImplementation(async () =>
    Response.json({ ...AGENT, actionColor: "#047857" }),
  );
  const onColour = vi.fn();
  show({}, onColour);
  await vi.waitFor(() => expect(onColour).toHaveBeenCalledWith("#047857"));
  expect(requested()).toEqual(["/chat/agent"]);
});

it("shows the logo of the account, or the agent where the page refuses it", async () => {
  const logo = "https://hermine.example/logo.svg";
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/chat/agent")
      ? Response.json({ ...AGENT, imageUrl: null, logoUrl: logo })
      : answer("1")(url),
  );
  await openLoaded();
  const image = chat()!.querySelector<HTMLImageElement>(`img[src="${logo}"]`)!;
  expect(screen.getByText("B")).toBeTruthy();
  fireEvent.load(image);
  expect(screen.queryByText("B")).toBeNull();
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
  localStorage.removeItem(CONSENT);
  (spy() as MockInstance).mockImplementation(() => {
    throw new DOMException("Denied");
  });
  await openLoaded();
  // The consent is not stored either.
  fireEvent.click(await screen.findByRole("button", { name: "Akzeptieren und loslegen" }));
  await screen.findByRole("textbox");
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

it("closes the chat when the page hides the widget, but not for a moment", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await openLoaded();
  const hide = (visibility: string) => (document.body.style.visibility = visibility);
  const seconds = (count: number) =>
    act(() => vi.advanceTimersByTimeAsync(count * 1000));
  hide("hidden");
  await seconds(1);
  hide("");
  await seconds(3);
  expect(chat()).toBeTruthy();
  hide("hidden");
  await seconds(3);
  hide("");
  expect(chat()).toBeNull();
});

it("stays open for a page that shows the widget only later", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.history.replaceState(null, "", "/?hermine_chat_open=true");
  document.body.style.visibility = "hidden";
  show();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  document.body.style.visibility = "";
  expect(chat()).toBeTruthy();
});

it("does not open when the page has taken it away", async () => {
  show();
  const opener = document.body.appendChild(document.createElement("a"));
  opener.className = "hermine-chat-opener";
  const place = screen.getByRole("button", { name: "Chat" }).closest("body > *")!;
  place.remove();
  await act(async () => fireEvent.click(opener));
  expect(fetchMock).not.toHaveBeenCalled();
  document.body.append(place);
  await act(async () => fireEvent.click(opener));
  expect(chat()).toBeTruthy();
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
  // Until the chat is there, Escape has to close it.
  expect(document.activeElement).toBe(chat());
  const field = await screen.findByRole("textbox");
  expect(document.activeElement).toBe(field);
  expect(screen.getByRole("button", { name: "Wann ist offen?" })).toBeTruthy();
  expect(screen.queryByText("Mehr dazu")).toBeNull();

  cleanup();
  await openLoaded();
  expect(await screen.findByRole("textbox")).toBeTruthy();
});

it.each([
  ["given for good", undefined, given(Date.now() - 9999 * HOUR), true],
  ["within its time", 24, given(Date.now() - 23 * HOUR), true],
  ["after its time", 24, given(Date.now() - 25 * HOUR), false],
  ["to a notice that has changed since", undefined, given(Date.now(), "Alt"), false],
  ["unreadable", undefined, "yes", false],
])("respects a consent: %s", async (_, ttl, stored, holds) => {
  localStorage.setItem(CONSENT, stored);
  await openLoaded({ privacyDisclaimerTtlHours: ttl });
  await screen.findByRole("log");
  expect(screen.queryByRole("textbox") !== null).toBe(holds);
});

it("asks again for another agent, and after version 1", async () => {
  await openLoaded();
  expect(await screen.findByRole("textbox")).toBeTruthy();
  cleanup();

  localStorage.setItem("hermine_chat_privacy_accepted", String(Date.now()));
  await openLoaded({ agentSlug: "other" });
  await screen.findByRole("button", { name: "Akzeptieren und loslegen" });
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("lets visitors withdraw their consent when the chat cannot be loaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/new") ? new Response(null, { status: 503 }) : answer("1")(url),
  );
  await openLoaded();
  await screen.findByText(/konnte nicht geladen werden/);
  click("Datenschutz");
  click("Zustimmung widerrufen");
  expect(localStorage.getItem(CONSENT)).toBeNull();
  // Agreeing again is another try.
  fetchMock.mockImplementation(answer("1"));
  await act(async () => click("Akzeptieren und loslegen"));
  expect(await screen.findByRole("textbox")).toBeTruthy();
});

it("asks again when another tab withdraws the consent while the chat is loading", async () => {
  localStorage.removeItem(CONSENT);
  fetchMock.mockImplementation((url: string) =>
    url.endsWith("/new") ? new Promise(() => {}) : answer("1")(url),
  );
  await openLoaded();
  click("Akzeptieren und loslegen");
  withdrawElsewhere();
  const accept = screen.getByRole("button", { name: "Akzeptieren und loslegen" });
  expect(accept.getAttribute("aria-disabled")).not.toBe("true");
});

it("asks again after the consent was withdrawn, here or in another tab", async () => {
  localStorage.setItem("hermine_chat_privacy_accepted", String(Date.now()));
  await openMenu();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Wann haben Sie" } });
  click("Zustimmung widerrufen");
  expect(screen.getByText("Ihre Zustimmung ist widerrufen.")).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(document.activeElement).toBe(chat());
  expect(disconnect).toHaveBeenCalledOnce();
  expect(localStorage.getItem(CONSENT)).toBeNull();
  // Version 1 does not go on with its consent either.
  expect(localStorage.getItem("hermine_chat_privacy_accepted")).toBeNull();
  // It can still be deleted.
  expect(screen.getByRole("button", { name: "Datenschutz" })).toBeTruthy();

  click("Akzeptieren und loslegen");
  expect(screen.getByDisplayValue("Wann haben Sie")).toBeTruthy();
  expect(screen.queryByText(/widerrufen/)).toBeNull();
  localStorage.removeItem(CONSENT);
  withdrawElsewhere();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("button", { name: "Akzeptieren und loslegen" })).toBeTruthy();
});

it("asks at every opening with 0 hours and keeps what the visitor has written", async () => {
  await openLoaded({ privacyDisclaimerTtlHours: 0 });
  fireEvent.click(await screen.findByText("Akzeptieren und loslegen"));
  fireEvent.change(await screen.findByRole("textbox"), {
    target: { value: "Wann haben Sie" },
  });

  click("Chat schließen");
  expect(disconnect).toHaveBeenCalledOnce();
  click("Chat");
  expect(screen.queryByRole("textbox")).toBeNull();
  await act(async () => {});
  expect(subscribeChannel).toHaveBeenCalledOnce();
  click("Akzeptieren und loslegen");
  expect(document.activeElement).toBe(screen.getByDisplayValue("Wann haben Sie"));
  expect(subscribeChannel).toHaveBeenCalledTimes(2);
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

it("creates one conversation for one consent, also after the last one was deleted before", async () => {
  localStorage.removeItem(CONSENT);
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  await openLoaded();
  click("Datenschutz");
  click("Chat endgültig löschen");
  await act(async () => click("Endgültig löschen"));
  await act(async () => click("Akzeptieren und loslegen"));
  await screen.findByRole("textbox");
  expect(requested().filter((path) => path.endsWith("/new"))).toHaveLength(1);
});

it("creates no conversation without a consent when the last try has failed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const works = answer("1");
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/new") ? new Response(null, { status: 503 }) : works(url),
  );
  await openLoaded({ privacyDisclaimerTtlHours: 0 });
  await act(async () => click("Akzeptieren und loslegen"));
  await screen.findByText(/konnte nicht geladen werden/);
  click("Chat schließen");
  fetchMock.mockImplementation(works);
  fetchMock.mockClear();
  await act(async () => click("Chat"));
  expect(requested()).toEqual([]);
  await act(async () => click("Akzeptieren und loslegen"));
  await screen.findByRole("textbox");
  expect(requested()).toEqual(["/c/account/agent/new", "/chat/conversations/1"]);
});

it("offers no actions for a conversation of version 1 that can be with another agent", async () => {
  localStorage.removeItem(CONSENT);
  localStorage.setItem("hermine_conversation_ids", '["7"]');
  await openLoaded();
  expect(screen.queryByRole("button", { name: "Datenschutz" })).toBeNull();
  localStorage.removeItem("hermine_conversation_ids");
});

it("says that it loads, then that it failed, and tries again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
  show();
  click("Chat");
  expect(screen.getByText("Chat wird geladen …")).toBeTruthy();
  await screen.findByText(/konnte nicht geladen werden/);

  fetchMock.mockImplementation(answer("2"));
  screen.getByRole("button", { name: "Erneut versuchen" }).focus();
  click("Erneut versuchen");
  expect(screen.getByText("Chat wird geladen …")).toBeTruthy();
  // The button is gone. Outside of the chat, Escape would not close it any more.
  expect(document.activeElement).toBe(chat());
  await screen.findByRole("dialog", { name: "Bürgerservice" });
  expect(screen.queryByText(/konnte nicht geladen werden/)).toBeNull();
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
    expect(requested()).toEqual([
      // Another tab can have used it.
      "/chat/conversations/1",
      "/c/account/agent/new",
      "/chat/conversations/2",
    ]),
  );
  expect(storedId()).toBe("2");
});

/** Opens a conversation in which the visitor has asked something. */
const openAsked = async (
  settings?: Partial<ISettings>,
  respond: () => Response = () => Response.json({ status: "deleted" }),
) => {
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  let id = 7;
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    if (init.method === "DELETE") return respond();
    if (url.endsWith("/new")) id++;
    if (!url.endsWith("/conversations/7")) return answer(String(id))(url);
    return Response.json({
      messages: [message({ id: "q", message_type: "user", result: "Wo?" })],
    });
  });
  await openLoaded(settings);
  await screen.findByText("Wo?");
  fetchMock.mockClear();
};
const question = () => screen.queryByRole("alertdialog");

it("asks before a new conversation leaves one with messages behind", async () => {
  await openAsked();
  click("Neue Unterhaltung");
  expect(question()!.textContent).toContain("später nicht mehr selbst löschen");
  expect(question()!.textContent).not.toContain("Sprachanruf");
  click("Abbrechen");
  expect(question()).toBeNull();
  expect(screen.getByText("Wo?")).toBeTruthy();
  expect(requested()).toEqual([]);

  click("Neue Unterhaltung");
  click("Ohne Löschen neu beginnen");
  expect(question()).toBeNull();
  await screen.findByRole("textbox");
  expect(requested()).toEqual(["/c/account/agent/new", "/chat/conversations/8"]);
  expect(deletions()).toHaveLength(0);
  expect(storedId()).toBe("8");
});

it("deletes the last conversation before the new one on request, and stays when that fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  let status = 500;
  await openAsked({}, () => new Response("{}", { status }));
  click("Neue Unterhaltung");
  click("Löschen und neu beginnen");
  expect(await screen.findByText(/konnte nicht gelöscht werden/)).toBeTruthy();
  expect(screen.getByText("Wo?")).toBeTruthy();
  expect(storedId()).toBe("7");

  status = 200;
  click("Löschen und neu beginnen");
  await screen.findByRole("textbox");
  expect(await screen.findByText("Ihr Chat wurde endgültig gelöscht.")).toBeTruthy();
  expect(question()).toBeNull();
  expect(requested()).toEqual([
    "/chat/conversations/7",
    "/chat/conversations/7",
    "/c/account/agent/new",
    "/chat/conversations/8",
  ]);
  expect(deletions()).toHaveLength(2);
});

it("offers no deletion before a new conversation where the page hides it", async () => {
  await openAsked({ privacyActionsEnabled: false });
  click("Neue Unterhaltung");
  expect(question()!.textContent).toContain("bleibt auf dem Server gespeichert");
  expect(screen.queryByRole("button", { name: /[Ll]öschen/ })).toBeNull();
  click("Neu beginnen");
  await vi.waitFor(() => expect(storedId()).toBe("8"));
  expect(deletions()).toHaveLength(0);
});

it.each([
  [true, "Der bisherige Chat bleibt gespeichert, bis Sie ihn hier unter „Datenschutz“ löschen oder seine Speicherdauer abläuft."],
  [false, "Der bisherige Chat bleibt auf dem Server gespeichert."],
])("says after a withdrawal what is still stored, with the actions: %s", async (privacyActionsEnabled, text) => {
  await openAsked({ privacyActionsEnabled });
  click("Datenschutz");
  click("Zustimmung widerrufen");
  expect(screen.getByText(`Ihre Zustimmung ist widerrufen. ${text}`)).toBeTruthy();
});

it("asks also when the last conversation of version 1 could not be loaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem("hermine_conversation_ids", '["7"]');
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/7") ? new Response(null, { status: 500 }) : answer("8")(url),
  );
  await openLoaded();
  await screen.findByText(/konnte nicht geladen werden/);
  click("Neue Unterhaltung");
  expect(question()).toBeTruthy();
  // It can be with another agent.
  expect(screen.queryByRole("button", { name: "Löschen und neu beginnen" })).toBeNull();
});

it("asks also when the last conversation could not be loaded", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/7") ? new Response(null, { status: 500 }) : answer("8")(url),
  );
  await openLoaded();
  await screen.findByText(/konnte nicht geladen werden/);
  click("Neue Unterhaltung");
  expect(question()).toBeTruthy();
  expect(storedId()).toBe("7");
});

/** Both tabs show conversation 7. Answers for this one, and what the other tab does. */
const openTwoTabs = async (saved: Record<string, unknown[]>) => {
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  const works = async (url: string) => {
    const id = url.split("/conversations/")[1];
    if (!id) return answer("9")(url);
    return id === "9" || saved[id]
      ? Response.json({ messages: saved[id] ?? [] })
      : new Response(null, { status: 404 });
  };
  fetchMock.mockImplementation(works);
  await openLoaded();
  await screen.findByRole("textbox");
  fetchMock.mockClear();
  return works;
};
const usedBy = (result: string) => [
  message({ id: "q", message_type: "user", result }),
];
const created = () => requested().filter((path) => path.endsWith("/new"));

it("goes on with the conversation another tab has started after it deleted this one", async () => {
  const saved: Record<string, unknown[]> = { 7: [] };
  await openTwoTabs(saved);
  delete saved["7"];
  saved["8"] = usedBy("Aus Tab 2");
  localStorage.setItem(CONVERSATION, '{"id":"8","token":"token"}');
  click("Neue Unterhaltung");
  expect(await screen.findByText("Aus Tab 2")).toBeTruthy();
  expect(screen.getByText(/Chat aus Ihrem anderen Tab/)).toBeTruthy();
  expect(storedId()).toBe("8");
  expect(created()).toEqual([]);
});

it("asks when another tab has used the conversation that is empty here", async () => {
  const saved: Record<string, unknown[]> = { 7: [] };
  await openTwoTabs(saved);
  saved["7"] = usedBy("Aus Tab 2");
  click("Neue Unterhaltung");
  await vi.waitFor(() => expect(question()).toBeTruthy());
  expect(created()).toEqual([]);
});

it("asks when nobody can say whether the conversation is empty", async () => {
  await openTwoTabs({ 7: [] });
  fetchMock.mockImplementation(() => Promise.reject(new TypeError("Failed to fetch")));
  click("Neue Unterhaltung");
  await vi.waitFor(() => expect(question()).toBeTruthy());
  expect(storedId()).toBe("7");
});

it("neither asks nor starts anything when the chat is closed in the meantime", async () => {
  await openTwoTabs({ 7: [] });
  let used = () => {};
  fetchMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        used = () => resolve(Response.json({ messages: usedBy("Aus Tab 2") }));
      }),
  );
  click("Neue Unterhaltung");
  // Nothing to write into or to delete that will be another chat in a moment.
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("button", { name: "Datenschutz" })).toBeNull();
  click("Chat schließen");
  await act(async () => used());
  click("Chat");
  expect(question()).toBeNull();
  expect(created()).toEqual([]);
});

it("leaves this conversation for the newer one of another tab, not both", async () => {
  await openTwoTabs({ 7: usedBy("Aus Tab 1"), 8: usedBy("Aus Tab 2") });
  localStorage.setItem(CONVERSATION, '{"id":"8","token":"token"}');
  click("Neue Unterhaltung");
  click("Ohne Löschen neu beginnen");
  expect(await screen.findByText("Aus Tab 2")).toBeTruthy();
  expect(storedId()).toBe("8");
  expect(created()).toEqual([]);
});

it("does not lose the newer one of another tab when the consent is given again in between", async () => {
  await openTwoTabs({ 7: usedBy("Aus Tab 1"), 8: usedBy("Aus Tab 2") });
  click("Neue Unterhaltung");
  localStorage.setItem(CONVERSATION, '{"id":"8","token":"token"}');
  withdrawElsewhere();
  click("Ohne Löschen neu beginnen");
  click("Akzeptieren und loslegen");
  expect(await screen.findByText("Aus Tab 2")).toBeTruthy();
  expect(storedId()).toBe("8");
  expect(created()).toEqual([]);
});

it("does not delete the one of another tab that could not be loaded here", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const works = await openTwoTabs({ 7: usedBy("Aus Tab 1"), 8: usedBy("Aus Tab 2") });
  localStorage.setItem(CONVERSATION, '{"id":"8","token":"token"}');
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/8") ? new Response(null, { status: 500 }) : works(url),
  );
  click("Neue Unterhaltung");
  click("Ohne Löschen neu beginnen");
  await screen.findByText(/konnte nicht geladen werden/);
  fetchMock.mockImplementation(works);
  click("Neue Unterhaltung");
  await act(async () => click("Löschen und neu beginnen"));
  expect(deletions().map(([url]) => url.split("/").at(-1))).toEqual(["7"]);
  expect(screen.getByText(/gelöscht.*Chat aus Ihrem anderen Tab/)).toBeTruthy();
  expect(await screen.findByText("Aus Tab 2")).toBeTruthy();
});

it("creates only one conversation when its first loading fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const works = await openTwoTabs({ 7: [] });
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/9") ? new Response(null, { status: 500 }) : works(url),
  );
  click("Neue Unterhaltung");
  await screen.findByText(/konnte nicht geladen werden/);
  fetchMock.mockImplementation(works);
  click("Erneut versuchen");
  await screen.findByRole("textbox");
  expect(created()).toHaveLength(1);
  expect(storedId()).toBe("9");
});

it.each([
  [
    "withdrawn in another tab",
    undefined,
    () => withdrawElsewhere(),
  ],
  [
    "over with the next opening",
    0,
    () => {
      click("Chat schließen");
      click("Chat");
    },
  ],
])("creates none when the consent is %s before the last one turns out to be gone", async (_, privacyDisclaimerTtlHours, end) => {
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  let turnsOutGone = () => {};
  fetchMock.mockImplementation((url: string) =>
    url.endsWith("/7")
      ? new Promise((resolve) => {
          turnsOutGone = () => resolve(new Response(null, { status: 404 }));
        })
      : answer("8")(url),
  );
  await openLoaded({ privacyDisclaimerTtlHours });
  if (privacyDisclaimerTtlHours === 0) click("Akzeptieren und loslegen");
  await vi.waitFor(() => expect(requested()).toContain("/chat/conversations/7"));
  end();
  await act(async () => turnsOutGone());
  expect(created()).toEqual([]);

  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/7") ? new Response(null, { status: 404 }) : answer("8")(url),
  );
  click("Akzeptieren und loslegen");
  await screen.findByRole("textbox");
  expect(created()).toHaveLength(1);
});

it("does not send a question again when the consent is withdrawn before", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const works = await openTwoTabs({ 7: [] });
  const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
  fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
    init.method === "POST" ? new Response(null, { status: 500 }) : works(url),
  );
  const field = screen.getByRole("textbox");
  fireEvent.change(field, { target: { value: "Wo ist das Amt?" } });
  fireEvent.keyDown(field, { key: "Enter" });
  const again = await screen.findByRole("button", { name: "Erneut versuchen" });
  expect(posts()).toHaveLength(1);

  let loaded = () => {};
  fetchMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        loaded = () => resolve(Response.json({ messages: [] }));
      }),
  );
  fireEvent.click(again);
  withdrawElsewhere();
  fetchMock.mockClear();
  await act(async () => loaded());
  expect(requested()).toEqual([]);

  // Nothing is lost.
  fetchMock.mockImplementation(works);
  await act(async () => click("Akzeptieren und loslegen"));
  expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
});

it("keeps the last conversation until there is a new one", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  await openLoaded();
  await vi.waitFor(() => expect(screen.queryByText(/geladen/)).toBeNull());
  // As a wrapper of the page around fetch can do.
  fetchMock.mockImplementation((url: string) =>
    url.endsWith("/new") ? Promise.reject() : answer("7")(url),
  );
  click("Neue Unterhaltung");
  await screen.findByText(/konnte nicht geladen werden/);
  expect(storedId()).toBe("7");

  // The next try is for a new one again, not for the last one.
  fetchMock.mockImplementation(answer("8"));
  click("Erneut versuchen");
  await vi.waitFor(() => expect(screen.queryByText(/geladen/)).toBeNull());
  expect(storedId()).toBe("8");
});

it("goes on with the last conversation of the visitor", async () => {
  localStorage.setItem(CONVERSATION, '{"id":"7","token":"token"}');
  await openLoaded();
  await screen.findByRole("textbox");
  expect(requested()).toEqual(["/chat/agent", "/chat/conversations/7"]);
});

it("offers no new conversation as long as one is loading", async () => {
  show();
  click("Chat");
  const button = screen.getByRole("button", { name: "Neue Unterhaltung" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  await screen.findByRole("textbox");
  expect(button.getAttribute("aria-disabled")).toBe("false");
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

it("links the title to the chat page on hermine.ai on request", async () => {
  await openLoaded();
  expect(screen.queryByRole("link", { name: /Chatseite/ })).toBeNull();
  cleanup();

  await openLoaded({ withConversationManagement: true });
  const link = await screen.findByRole<HTMLAnchorElement>("link", {
    name: "Bürgerservice, Chatseite in neuem Tab öffnen, ohne diese Unterhaltung",
  });
  expect(link.href).toBe(
    "https://hermine.example/c/account/agent",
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

/** Opens the menu with the consent given and answers what it asks for. */
const openMenu = async (
  settings?: Partial<ISettings>,
  respond: () => Response | Promise<Response> = () => Response.json({}),
) => {
  fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
    init.method === "DELETE" || url.endsWith("/export")
      ? respond()
      : answer("1")(url),
  );
  await openLoaded(settings);
  fireEvent.click(await screen.findByRole("button", { name: "Datenschutz" }));
};
const menuTexts = () =>
  screen
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent)
    .slice(1); // The example question.
const deletions = () =>
  fetchMock.mock.calls.filter(([, init]) => init.method === "DELETE");

it("shows the privacy notice again on request", async () => {
  await openMenu();
  click("Datenschutzhinweis anzeigen");
  const notice = screen.getByRole("dialog", { name: "Datenschutzhinweis" });
  expect(notice.textContent).toContain("Es antwortet eine KI.");
  // Closes the notice, not the chat.
  fireEvent.keyDown(notice, { key: "Escape" });
  expect(notice.isConnected).toBe(false);
  expect(screen.getByRole("dialog", { name: "Bürgerservice" })).toBeTruthy();
  expect(document.activeElement?.textContent).toBe("Datenschutz");
  click("Datenschutz");
  click("Datenschutzhinweis anzeigen");
  click("Schließen");
  expect(screen.queryByText("Mehr dazu")).toBeNull();
  expect(document.activeElement?.textContent).toBe("Datenschutz");
});

it("does not open the notice again by itself after another consent", async () => {
  await openMenu();
  click("Datenschutzhinweis anzeigen");
  withdrawElsewhere();
  await act(async () => click("Akzeptieren und loslegen"));
  expect(screen.queryByRole("dialog", { name: "Datenschutzhinweis" })).toBeNull();
});

it("offers the notice only where it is not on the screen, the actions unless the page hides them", async () => {
  const notice = ["Datenschutzhinweis anzeigen", "Zustimmung widerrufen"];
  const actions = [
    "Chat-Kennung kopieren",
    "Meine Daten herunterladen",
    "Chat endgültig löschen",
  ];
  await openMenu();
  expect(menuTexts()).toEqual([...notice, ...actions]);

  cleanup();
  await openMenu({ privacyActionsEnabled: false });
  expect(menuTexts()).toEqual(notice);

  // Whoever does not agree again can still delete the chat.
  cleanup();
  await openMenu({ privacyDisclaimerTtlHours: 0 });
  expect(
    screen.getAllByRole("listitem").map(({ textContent }) => textContent),
  ).toEqual(actions);

  cleanup();
  await openLoaded({
    privacyActionsEnabled: false,
    privacyDisclaimerTtlHours: 0,
  });
  await screen.findByRole("button", { name: "Akzeptieren und loslegen" });
  expect(screen.queryByRole("button", { name: "Datenschutz" })).toBeNull();
});

it("closes the menu with Escape, with a click next to it and when the focus goes on", async () => {
  await openMenu();
  const trigger = screen.getByRole("button", { name: "Datenschutz" });
  const isOpen = () => trigger.getAttribute("aria-expanded") === "true";
  const copy = () => screen.getByText("Chat-Kennung kopieren");
  fireEvent.keyDown(copy(), { key: "Escape" });
  expect(isOpen()).toBe(false);
  expect(document.activeElement).toBe(trigger);
  expect(chat()).toBeTruthy();

  fireEvent.click(trigger);
  fireEvent.pointerDown(copy());
  expect(isOpen()).toBe(true);
  fireEvent.pointerDown(document.body);
  expect(isOpen()).toBe(false);

  fireEvent.click(trigger);
  act(() => copy().focus());
  expect(isOpen()).toBe(true);
  act(() => screen.getByRole("textbox").focus());
  expect(isOpen()).toBe(false);
});

it("copies the chat id, or shows it where the browser refuses", async () => {
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal("navigator", { language: "de-DE", clipboard: { writeText } });
  await openMenu();
  click("Chat-Kennung kopieren");
  expect(await screen.findByText(/^Chat-Kennung kopiert/)).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith("1");

  // Without https there is no clipboard at all.
  vi.stubGlobal("navigator", { language: "de-DE" });
  click("Datenschutz");
  click("Chat-Kennung kopieren");
  expect(await screen.findByText(/^Ihre Chat-Kennung/)).toBeTruthy();
  expect(screen.getByText("1")).toBeTruthy();
});

it.each([
  ["refuses", () => new Response(null, { status: 500 })],
  ["cannot be reached", () => Promise.reject(new TypeError("Failed to fetch"))],
])("says when the server %s", async (_, respond) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await openMenu({}, respond);
  click("Meine Daten herunterladen");
  expect(
    await screen.findByText(/konnten nicht heruntergeladen werden/),
  ).toBeTruthy();

  click("Datenschutz");
  click("Chat endgültig löschen");
  click("Endgültig löschen");
  expect(await screen.findByText(/konnte nicht gelöscht werden/)).toBeTruthy();
  // The question stays, for the next try.
  click("Endgültig löschen");
  await vi.waitFor(() => expect(deletions()).toHaveLength(2));
});

it("deletes the chat only after a confirmation, then starts a new one", async () => {
  let finish = (_: Response) => {};
  await openMenu({}, () => new Promise((resolve) => (finish = resolve)));
  click("Chat endgültig löschen");
  click("Abbrechen");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(deletions()).toHaveLength(0);

  click("Datenschutz");
  click("Chat endgültig löschen");
  click("Endgültig löschen");
  // Impatient visitors.
  expect(screen.getByText("Wird gelöscht …")).toBeTruthy();
  click("Endgültig löschen");
  click("Abbrechen");
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  expect(deletions()).toHaveLength(1);
  const [[url, { headers }]] = deletions();
  expect(url).toBe("https://hermine.example/chat/conversations/1");
  expect(headers.get("X-Conversation-Token")).toBe("token");

  fetchMock.mockImplementation(answer("2"));
  await act(async () => finish(Response.json({ status: "deleted" })));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByText("Ihr Chat wurde endgültig gelöscht.")).toBeTruthy();
  expect(document.activeElement).toBe(chat());
  expect(await screen.findByRole("textbox")).toBeTruthy();
  expect(storedId()).toBe("2");
  // Agreed once, also for the next chat.
  expect(localStorage.getItem(CONSENT)).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Wann ist offen?" }));
  expect(screen.queryByText("Ihr Chat wurde endgültig gelöscht.")).toBeNull();
  await act(async () => {});
});

it("says when the chat is no longer there, and starts a new one", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await openMenu({}, () => new Response(null, { status: 404 }));
  // Another tab has deleted the chat or started a new one. Both remove the token.
  localStorage.removeItem(CONVERSATION);
  click("Meine Daten herunterladen");
  expect(await screen.findByText(/^Der bisherige Chat ist/)).toBeTruthy();
  click("Datenschutz");
  click("Chat endgültig löschen");
  click("Endgültig löschen");
  expect(await screen.findByText(/^Der bisherige Chat ist/)).toBeTruthy();
  expect(deletions()[0][1].headers.get("X-Conversation-Token")).toBe("token");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await screen.findByRole("textbox");
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith("/new"))).toHaveLength(2);
});

it("forgets a deleted chat also when no new one can be created", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await openMenu({}, () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 503 }));
    return Response.json({ status: "deleted" });
  });
  click("Chat endgültig löschen");
  click("Endgültig löschen");
  expect(await screen.findByText(/konnte nicht geladen werden/)).toBeTruthy();
  expect(localStorage.getItem(CONVERSATION)).toBe("{}");
});

it.each([
  ["at the top", 0],
  ["below the messages", 1],
])("takes the texts along from a chat that another tab has deleted, with the button %s", async (_, index) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await openLoaded();
  await screen.findByRole("textbox");
  fetchMock.mockImplementation(async () => new Response(null, { status: 404 }));
  const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");
  const type = (value: string) => fireEvent.change(field(), { target: { value } });
  type("Wo ist das Amt?");
  fireEvent.keyDown(field(), { key: "Enter" });
  type("Und wann?");
  expect(await screen.findByText(/^Der bisherige Chat ist/)).toBeTruthy();
  expect(screen.queryByText(/versuchen/)).toBeNull();

  fetchMock.mockImplementation(answer("2"));
  const buttons = screen.getAllByRole("button", { name: "Neue Unterhaltung" });
  expect(buttons).toHaveLength(2);
  fireEvent.click(buttons[index]);
  await screen.findByText("Wann ist offen?");
  expect(screen.queryByText(/^Der bisherige Chat ist/)).toBeNull();
  expect(field().value).toBe("Wo ist das Amt?\nUnd wann?");
  expect(storedId()).toBe("2");

  // Only this once.
  fetchMock.mockImplementation(answer("3"));
  click("Neue Unterhaltung");
  await vi.waitFor(() => expect(storedId()).toBe("3"));
  await screen.findByText("Wann ist offen?");
  expect(field().value).toBe("");
});

it("does not delete what is still being downloaded", async () => {
  Object.assign(URL, { createObjectURL: () => "#", revokeObjectURL() {} });
  let finish = (_: Response) => {};
  await openMenu({}, () => new Promise((resolve) => (finish = resolve)));
  click("Meine Daten herunterladen");
  click("Datenschutz");
  click("Chat endgültig löschen");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByText(/^Ihre Daten werden/)).toBeTruthy();
  // A new conversation would leave it behind, too.
  const next = screen.getByRole("button", { name: "Neue Unterhaltung" });
  expect(next.getAttribute("aria-disabled")).toBe("true");

  await act(async () => finish(Response.json({})));
  expect(screen.getByText("Ihre Daten wurden heruntergeladen.")).toBeTruthy();
  click("Chat endgültig löschen");
  expect(screen.getByRole("alertdialog")).toBeTruthy();
});

it("shows the result of a choice until the menu or the chat is opened again", async () => {
  vi.stubGlobal("navigator", { language: "de-DE" });
  await openMenu();
  const result = () => screen.queryByText(/^Ihre Chat-Kennung/);
  click("Chat-Kennung kopieren");
  expect(result()).toBeTruthy();
  click("Datenschutz");
  expect(result()).toBeNull();

  click("Chat-Kennung kopieren");
  click("Chat schließen");
  click("Chat");
  expect(result()).toBeNull();
});

it("names the software behind the chat, also without a consent", async () => {
  localStorage.removeItem(CONSENT);
  await openLoaded();
  const link = screen.getByRole<HTMLAnchorElement>("link", {
    name: "Bereitgestellt von hermine.ai",
  });
  expect(link.href).toBe("https://hermine.ai/");
  expect(link.target).toBe("_blank");
});
