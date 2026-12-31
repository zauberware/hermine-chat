import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, expect, it, vi, type Mock } from "vitest";
import type { IConversation, IMessage } from "../api";
// Recorded from hermine.ai, two answers of an agent with tools.
import recorded from "../recordedEvents.json";
import { adoptSettings, type ISettings } from "../settings";
import {
  subscribeChannel,
  type AnswerEvent,
} from "../utils/channels/conversation_channel";
import { Chat } from "./Chat";

vi.mock("../utils/channels/conversation_channel", () => ({
  subscribeChannel: vi.fn(() => () => {}),
}));

const message = (fields: Partial<IMessage>): IMessage => ({
  id: "welcome",
  message_type: "ai",
  result: "Willkommen im **Rathaus**.",
  is_finished: true,
  has_errors: false,
  ...fields,
});
const question = message({
  id: "q1",
  message_type: "user",
  result: "Wann ist offen?",
});
const unwritten = message({ id: "a1", result: "...", is_finished: false });

/** What the server has saved. */
let saved: IMessage[];
let respond: (path: string) => Response | Promise<Response>;
let load: () => Response | Promise<Response>;
const fetchMock = vi.fn(async (url: string, _init: RequestInit) => {
  const path = url.replace("https://hermine.example", "");
  return path === "/chat/conversations/1" ? load() : respond(path);
});
const requests = (method: string) =>
  fetchMock.mock.calls.filter(([, init]) => init.method === method);

const show = (
  conversation: Partial<IConversation> = {},
  settings: Partial<ISettings> = {},
  accepted = true,
) => {
  const chat = (calling = false) => (
    <Chat
      settings={
        adoptSettings({
          accountId: "account",
          agentSlug: "agent",
          target: "https://hermine.example",
          ...settings,
        }).settings
      }
      conversation={{
        conversationId: "1",
        messages: saved,
        prompts: ["Wann ist offen?", "", null],
        privacyDisclaimer: "Hinweis",
        ...conversation,
      }}
      accepted={accepted}
      onAccept={() => {}}
      onSend={() => {}}
      title="Bürgerservice"
      calling={calling}
      escape={{ current: undefined }}
      onCallEnd={() => {}}
    />
  );
  // As in the widget, which keeps the closed chat.
  const { rerender, ...rest } = render(<Activity>{chat()}</Activity>);
  return {
    ...rest,
    close: () => rerender(<Activity mode="hidden">{chat()}</Activity>),
    reopen: () => rerender(<Activity>{chat()}</Activity>),
    call: () => rerender(<Activity>{chat(true)}</Activity>),
  };
};

const status = (code: number) => new Response(null, { status: code });
/** What is on the screen. A screen reader hears the same from a line next to it. */
const log = () => within(screen.getByRole("log"));
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const button = (name: string) => screen.getByRole("button", { name });
const ask = (text = "Wann ist offen?") => {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.keyDown(field(), { key: "Enter" });
};
const channel = () => vi.mocked(subscribeChannel).mock.lastCall![2];
const receive = (event: Partial<AnswerEvent>) =>
  act(async () =>
    channel().received({
      id: "a1",
      result: "...",
      is_finished: false,
      ...event,
    }),
  );
const askAndWait = async () => {
  ask();
  await vi.waitFor(() => expect(requests("POST")).toHaveLength(1));
  await act(async () => {});
};

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("hermine_conversation_tokens", '{"1":"token"}');
  saved = [message({})];
  load = () => Response.json({ messages: saved, prompts: [] });
  respond = (path) => {
    if (path === "/conversations/1/messages") {
      saved = [message({}), question, unwritten];
      return Response.json({ status: "ok", id: "q1" }, { status: 201 });
    }
    return Response.json({ status: "ok" });
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "innerText");
  localStorage.clear();
});

it("starts with the welcome, the examples and the notice that an AI answers", async () => {
  show();
  expect(screen.getByText("Rathaus").tagName).toBe("STRONG");
  expect(screen.getByText(/erstellt eine KI/)).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(1);

  fireEvent.click(button("Wann ist offen?"));
  await vi.waitFor(() => expect(requests("POST")).toHaveLength(1));
  await act(async () => {});
  const [url, { body, headers }] = requests("POST")[0];
  expect(url).toBe("https://hermine.example/conversations/1/messages");
  expect(JSON.parse(body as string)).toEqual({
    message: { result: "Wann ist offen?" },
  });
  expect((headers as Headers).get("X-Conversation-Token")).toBe("token");
  // The examples are gone, the notice stays.
  expect(screen.queryByRole("listitem")).toBeNull();
  expect(screen.getByText(/erstellt eine KI/)).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("log"));
});

it("shows the answer while it is written, then as it was saved", async () => {
  show();
  await askAndWait();
  expect(field().value).toBe("");
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();

  await receive({ result: "Das Rathaus" });
  expect(screen.getByText("Das Rathaus")).toBeTruthy();
  expect(log().queryByText("Antwort wird erstellt …")).toBeNull();
  // A saved conversation that is older than the last piece.
  await act(async () => channel().connected());
  expect(screen.getByText("Das Rathaus")).toBeTruthy();

  await receive({ result: "Ab 8 Uhr.", is_finished: true, has_errors: false });
  // Overtaken by the end.
  await receive({ result: "Das Rathaus öffnet" });
  await act(async () => channel().connected());
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
  expect(button("Senden")).toBeTruthy();
});

it("shows a piece of the answer that is faster than the saved conversation", async () => {
  load = () => new Promise(() => {});
  show();
  await askAndWait();
  await receive({ result: "Das" });
  await receive({ result: "Das Rathaus" });
  expect(screen.getByText("Das Rathaus")).toBeTruthy();
  expect(log().queryByText("Antwort wird erstellt …")).toBeNull();
});

it("keeps a question that a slow request for the conversation does not know", async () => {
  let arrive = () => {};
  show();
  const before = Response.json({ messages: saved, prompts: [] });
  load = () => new Promise((resolve) => (arrive = () => resolve(before)));
  act(() => {
    channel().connected();
  });
  load = () => Response.json({ messages: saved, prompts: [] });
  await askAndWait();
  await act(async () => arrive());
  expect(screen.getAllByText("Wann ist offen?")).toHaveLength(1);
  expect(button("Antwort anhalten")).toBeTruthy();
});

it("starts again when the server does, after an error", async () => {
  show();
  await askAndWait();
  await receive({ result: "Das Rathaus" });
  await receive({ result: "..." });
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  await receive({ result: "Das" });
  expect(screen.getByText("Das")).toBeTruthy();
});

it("does not call a question lost when only the answer to it was", async () => {
  respond = () => {
    saved = [message({}), question, unwritten];
    return Promise.reject(new TypeError("Failed"));
  };
  show();
  await askAndWait();
  expect(screen.getAllByText("Wann ist offen?")).toHaveLength(1);
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  expect(screen.queryByText(/nicht gesendet/)).toBeNull();
  expect(field().value).toBe("");
});

it("keeps what is typed when an example is clicked", async () => {
  show();
  fireEvent.change(field(), { target: { value: "Entwurf" } });
  fireEvent.click(button("Wann ist offen?"));
  await act(async () => {});
  expect(field().value).toBe("Entwurf");
});

it("sends with Enter, but not while composing, with Shift, without a text or during an answer", async () => {
  show();
  fireEvent.change(field(), { target: { value: "Hallo" } });
  fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
  // Safari, for the Enter that ends it.
  fireEvent.keyDown(field(), { key: "Enter", keyCode: 229 });
  fireEvent.keyDown(field(), { key: "Enter", shiftKey: true });
  fireEvent.change(field(), { target: { value: " \n" } });
  fireEvent.keyDown(field(), { key: "Enter" });
  fireEvent.click(button("Senden"));
  expect(requests("POST")).toHaveLength(0);

  await askAndWait();
  ask("Noch etwas");
  expect(requests("POST")).toHaveLength(1);
  expect(field().value).toBe("Noch etwas");
});

it("stops the answer on the server and keeps what is written", async () => {
  show();
  await askAndWait();
  await receive({ result: "Das Rathaus" });

  respond = () => {
    saved = [
      message({}),
      question,
      message({ id: "a1", result: "Das Rathaus\n\n---\n*Abgebrochen*" }),
    ];
    return Response.json({ status: "ok" });
  };
  fireEvent.click(button("Antwort anhalten"));
  // A second click has nothing more to stop.
  fireEvent.click(button("Antwort anhalten"));
  await screen.findByText("Abgebrochen");
  expect(screen.getByText("Das Rathaus")).toBeTruthy();
  expect(button("Senden")).toBeTruthy();
  // For the next question.
  expect(document.activeElement).toBe(field());
  const [, ...stops] = requests("POST");
  expect(stops.map(([url]) => url)).toEqual([
    "https://hermine.example/chat/conversations/1/stop?locale=de",
  ]);
  expect((stops[0][1].headers as Headers).get("X-Conversation-Token")).toBe(
    "token",
  );
});

it("stops only when the server has the question", async () => {
  let arrive = () => {};
  const paths: string[] = [];
  const respondNow = respond;
  respond = (path) => {
    paths.push(path);
    return path.endsWith("/messages")
      ? new Promise((resolve) => (arrive = () => resolve(respondNow(path))))
      : respondNow(path);
  };
  show();
  ask();
  await vi.waitFor(() => expect(paths).toHaveLength(1));
  fireEvent.click(button("Antwort anhalten"));
  await act(async () => {});
  expect(paths).toHaveLength(1);

  arrive();
  await vi.waitFor(() =>
    expect(paths[1]).toBe("/chat/conversations/1/stop?locale=de"),
  );
});

it("says when the answer cannot be stopped, and lets the visitor try again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  show();
  await askAndWait();
  respond = () => status(502);
  fireEvent.click(button("Antwort anhalten"));
  await screen.findByText("Die Antwort konnte nicht angehalten werden.");
  expect(button("Antwort anhalten").getAttribute("aria-disabled")).toBe(
    "false",
  );

  await receive({ result: "Ab 8 Uhr.", is_finished: true });
  expect(screen.queryByText(/nicht angehalten/)).toBeNull();
});

it.each([
  ["refuses it", () => status(422), /konnte nicht gesendet werden/],
  ["does not take for now", () => status(429), /zu viele Anfragen/],
  ["is too broken for", () => status(503), /nicht erreichbar/],
  [
    "is not there for",
    () => Promise.reject(new TypeError("Failed")),
    /nicht erreichbar/,
  ],
])("gives a message back that the server %s", async (_, failure, text) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  respond = failure;
  show();
  ask();
  await screen.findByText(text);
  expect(field().value).toBe("Wann ist offen?");
  expect(log().queryByText("Antwort wird erstellt …")).toBeNull();
});

it.each([
  [undefined, /konnte nicht erstellt werden/, 1],
  ["busy", /sehr viele Fragen/, 1],
  // Trying again does not help before the limit is lifted.
  ["limit", /keine weiteren Fragen/, 0],
] as const)(
  "says that an answer failed, not with the text of the server, reason: %s",
  async (error_reason, text, retries) => {
    show();
    await askAndWait();
    await receive({
      result: "Timeout",
      is_finished: true,
      has_errors: true,
      error_reason,
    });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText("Timeout")).toBeNull();
    expect(screen.queryAllByText("Erneut versuchen")).toHaveLength(retries);
    expect(button("Senden")).toBeTruthy();
  },
);

const failed = message({ id: "a1", result: "Timeout", has_errors: true });

it("starts a failed answer again and shows the new one", async () => {
  saved = [message({}), question, failed];
  show();
  respond = () => {
    saved = [message({}), question, unwritten];
    return Response.json({ status: "ok" });
  };
  fireEvent.click(button("Erneut versuchen"));
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  expect(screen.queryByText(/konnte nicht erstellt werden/)).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("log"));
  await act(async () => {});
  const [[url, { headers }], ...more] = requests("POST");
  expect(url).toBe("https://hermine.example/chat/conversations/a1/rerun");
  expect((headers as Headers).get("X-Conversation-Token")).toBe("token");
  expect(more).toHaveLength(0);

  await receive({ result: "Ab 8 Uhr.", is_finished: true, has_errors: false });
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
});

it("lets an answer that ended without a text be tried again", () => {
  saved = [message({}), question, message({ id: "a1", result: "" })];
  show();
  expect(screen.getByText(/konnte nicht erstellt werden/)).toBeTruthy();
  expect(button("Erneut versuchen")).toBeTruthy();
});

it("does not go back to the last answer that is loaded once more in between", async () => {
  saved = [message({}), question, failed];
  show();
  let start = (_: Response) => {};
  respond = () => new Promise<Response>((resolve) => (start = resolve));
  fireEvent.click(button("Erneut versuchen"));
  await act(async () => channel().connected());
  await act(async () => start(Response.json({ status: "ok" })));
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
});

it("keeps a new answer that is faster than the reply to the request", async () => {
  saved = [message({}), question, failed];
  show();
  let start = (_: Response) => {};
  respond = () => new Promise<Response>((resolve) => (start = resolve));
  fireEvent.click(button("Erneut versuchen"));
  // It fails for the same reason, with the same text.
  await receive({ ...failed });
  await act(async () => start(Response.json({ status: "ok" })));
  expect(button("Erneut versuchen")).toBeTruthy();
});

it("stops a new answer only when the server has the request for it", async () => {
  saved = [message({}), question, failed];
  show();
  const paths: string[] = [];
  let start = (_: Response) => {};
  respond = (path) => {
    paths.push(path);
    return paths.length === 1
      ? new Promise<Response>((resolve) => (start = resolve))
      : Response.json({ status: "ok" });
  };
  fireEvent.click(button("Erneut versuchen"));
  await vi.waitFor(() => expect(paths).toHaveLength(1));
  fireEvent.click(button("Antwort anhalten"));
  await act(async () => {});
  expect(paths).toHaveLength(1);
  start(Response.json({ status: "ok" }));
  await vi.waitFor(() => expect(paths[1]).toMatch(/\/1\/stop/));
});

const answered = message({ id: "a1", result: "Ab 8 Uhr." });
const pressed = (name: string) =>
  button(name).getAttribute("aria-pressed") === "true";
/** The server keeps one rating for each answer. */
const saveFeedback = () => {
  respond = () => {
    const { sentiment, toggle } = feedbackSent().at(-1);
    return Response.json({ feedback: toggle ? null : { sentiment } });
  };
};
const feedbackSent = () =>
  requests("POST").map(([url, { body }]) => {
    expect(url).toBe(
      "https://hermine.example/chat/conversations/1/messages/a1/feedback",
    );
    return JSON.parse(body as string).message;
  });

it("rates an answer, changes the rating and takes it back", async () => {
  saved = [message({}), question, answered];
  saveFeedback();
  show();
  // Not the welcome.
  expect(screen.getAllByRole("button", { name: "Antwort war hilfreich" })).toHaveLength(1);

  fireEvent.click(button("Antwort war hilfreich"));
  // A second click before the server has answered would take it back.
  fireEvent.click(button("Antwort war hilfreich"));
  await screen.findByText("Danke für Ihre Bewertung.");
  expect(pressed("Antwort war hilfreich")).toBe(true);
  fireEvent.click(button("Antwort war nicht hilfreich"));
  await act(async () => {});
  expect(pressed("Antwort war hilfreich")).toBe(false);
  expect(pressed("Antwort war nicht hilfreich")).toBe(true);
  fireEvent.click(button("Antwort war nicht hilfreich"));
  await act(async () => {});
  expect(pressed("Antwort war nicht hilfreich")).toBe(false);
  expect(screen.queryByText(/Danke/)).toBeNull();
  expect(feedbackSent()).toEqual([
    { sentiment: "positive" },
    { sentiment: "negative" },
    { sentiment: "negative", toggle: "1" },
  ]);
});

it("does not show a rating that the server has not saved", async () => {
  saved = [message({}), question, { ...answered, feedback_sentiment: "negative" }];
  respond = () => status(422);
  show();
  expect(pressed("Antwort war nicht hilfreich")).toBe(true);
  fireEvent.click(button("Antwort war hilfreich"));
  await screen.findByText(/konnte nicht gespeichert werden/);
  expect(pressed("Antwort war hilfreich")).toBe(false);
  expect(pressed("Antwort war nicht hilfreich")).toBe(true);
});

it("sends a comment, and shares the chat only when the visitor wants it", async () => {
  saved = [message({}), question, answered];
  saveFeedback();
  show();
  expect(screen.queryByRole("button", { name: "Kommentar schreiben" })).toBeNull();
  fireEvent.click(button("Antwort war nicht hilfreich"));
  fireEvent.click(await screen.findByRole("button", { name: "Kommentar schreiben" }));
  const comment = () =>
    screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ihr Kommentar" });
  const send = () =>
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Senden" }),
    );
  send();
  expect(feedbackSent()).toHaveLength(1);

  // What is typed is not lost.
  const save = respond;
  respond = () => status(503);
  fireEvent.change(comment(), { target: { value: " Montag fehlt. " } });
  send();
  await screen.findByText(/Kommentar konnte nicht gesendet werden/);
  respond = save;
  send();
  await screen.findByText("Vielen Dank, Ihr Kommentar ist angekommen.");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(feedbackSent().at(-1)).toEqual({
    sentiment: "negative",
    comment: "Montag fehlt.",
    share_conversation: false,
  });

  // The next one takes its place.
  fireEvent.click(button("Kommentar schreiben"));
  expect(comment().value).toBe("Montag fehlt.");
  // Closed by mistake.
  fireEvent.change(comment(), { target: { value: "Montag fehlt, bitte" } });
  fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
  fireEvent.click(button("Kommentar schreiben"));
  expect(comment().value).toBe("Montag fehlt, bitte");
  fireEvent.click(screen.getByRole("checkbox", { name: /teilen/ }));
  send();
  await act(async () => {});
  expect(feedbackSent().at(-1).share_conversation).toBe(true);
});

it("offers files of an answer as downloads", () => {
  const files = "/rails/active_storage/blobs/redirect/abc";
  saved = [
    message({
      result: `[Antrag](https://hermine.example${files}/antrag.pdf) [Satzung](${files}/satzung.pdf#page=3) [Termin](https://rathaus.example/rails)`,
    }),
  ];
  show();
  const address = (name: string) =>
    screen.getByRole<HTMLAnchorElement>("link", { name }).href;
  expect(address("Antrag (Herunterladen)")).toBe(
    `https://hermine.example${files}/antrag.pdf?disposition=attachment`,
  );
  // A source, to read that page.
  expect(address("Satzung")).toBe(`https://hermine.example${files}/satzung.pdf#page=3`);
  expect(address("Termin")).toBe("https://rathaus.example/rails");
});

it("lists the links of a finished answer as sources, each address once", async () => {
  const file = "/rails/active_storage/blobs/redirect/abc/Satzung%20Stadt.pdf";
  const text = `[Willkommen](https://rathaus.example/welcome)`;
  const links = [
    "[1](https://www.rathaus.example/service/zeiten/)",
    "[2](https://www.rathaus.example/service/zeiten/#montag)",
    `[[3]](${file}#page=3)`,
    `[Satzung](${file}#page=5)`,
    `[4](${file.replace("abc", "def")})`,
    "[5](https://rathaus.example/a/b/c/index.php?id=7&from=/d/)",
    "[**Termin** buchen](https://termine.example)",
    "https://rathaus.example/%E4mter",
    "[Mail](mailto:rathaus@rathaus.example)",
    "[Böse](javascript:alert(1))",
    "[Fehlt](hermine://datasources/Fehlt.pdf)",
    "![Karte](https://other.example/karte.png)",
  ];
  saved = [message({ result: text }), question, unwritten];
  show();
  const sources = () => {
    const list = screen.queryByRole("list", { name: "Quellen" });
    return (
      list &&
      within(list)
        .getAllByRole<HTMLAnchorElement>("link")
        .map(({ textContent, href }) => [textContent!.trim(), href])
    );
  };
  await receive({ result: links.join(" ") });
  expect(sources()).toBeNull();
  await receive({ result: links.join(" "), is_finished: true });
  expect(sources()).toEqual([
    ["rathaus.example/service/zeiten", "https://www.rathaus.example/service/zeiten/"],
    ["Satzung", `https://hermine.example${file}#page=5`],
    [
      "Satzung Stadt.pdf",
      `https://hermine.example${file.replace("abc", "def")}?disposition=attachment`,
    ],
    [
      "rathaus.example/a/b/c/index.php?id=7&from=/d",
      "https://rathaus.example/a/b/c/index.php?id=7&from=/d/",
    ],
  ]);
  fireEvent.click(button("Alle anzeigen (6)"));
  // Or the keyboard would go on behind them.
  expect(document.activeElement!.textContent).toBe("Termin buchen");
  expect(sources()!.slice(4)).toEqual([
    ["Termin buchen", "https://termine.example/"],
    ["rathaus.example/%E4mter", "https://rathaus.example/%E4mter"],
  ]);
  fireEvent.click(button("Weniger anzeigen"));
  expect(sources()).toHaveLength(4);

  await receive({ result: "Ab 8 Uhr.", is_finished: true });
  expect(sources()).toBeNull();
});

it("tells the pages of a site apart that has them behind the #", async () => {
  const page = "https://portal.example/#/service";
  saved = [question, message({ id: "a1", result: `[1](${page}/pass) [2](${page}/umzug)` })];
  show();
  expect(screen.getByRole("link", { name: "portal.example/#/service/pass" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "portal.example/#/service/umzug" })).toBeTruthy();
});

it("creates only the last answer again, and none without a question or a consent", async () => {
  const again = "Antwort neu erzeugen";
  const { unmount } = show();
  expect(screen.queryByRole("button", { name: again })).toBeNull();
  unmount();

  const first = message({ id: "a0", result: "Ab 7 Uhr." });
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  saved = [message({}), { ...question, id: "q0" }, first, question, last];
  const withoutConsent = show({}, {}, false);
  expect(screen.queryByRole("button", { name: again })).toBeNull();
  withoutConsent.unmount();
  show();
  fireEvent.click(button(again));
  expect(screen.queryByText("Ab 8 Uhr.")).toBeNull();
  // Shorter than the last one.
  await receive({ result: "Um 8." });
  expect(screen.getByText("Um 8.")).toBeTruthy();
  expect(screen.getByText("Ab 7 Uhr.")).toBeTruthy();
});

it("does not take over the rating of the last answer", async () => {
  const rated = { ...answered, feedback_sentiment: "negative", feedback: "Zu kurz" };
  saved = [message({}), question, rated as IMessage];
  show();
  respond = () => Response.json({ status: "ok" });
  fireEvent.click(button("Antwort neu erzeugen"));
  await receive({ result: "Um 8.", is_finished: true, has_errors: false });
  expect(pressed("Antwort war nicht hilfreich")).toBe(false);

  // The server could take one that is still on its way for the next answer.
  let save = (_: Response) => {};
  const paths: string[] = [];
  respond = (path) => {
    paths.push(path);
    return new Promise<Response>((resolve) => (save = resolve));
  };
  fireEvent.click(button("Antwort war nicht hilfreich"));
  fireEvent.click(button("Antwort neu erzeugen"));
  expect(paths).toEqual([expect.stringMatching(/feedback$/)]);
  await act(async () =>
    save(Response.json({ feedback: { sentiment: "negative" } })),
  );
  fireEvent.click(button("Antwort neu erzeugen"));
  expect(paths[1]).toMatch(/rerun$/);
});

it("keeps the answer when it cannot be created again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  saved = [message({}), question, last];
  show();
  respond = () => status(404);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/konnte nicht neu erzeugt werden/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  // The server asks for the limit before it empties the answer.
  respond = () => status(402);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/keine weiteren Fragen/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  // Nothing at all gets through.
  respond = load = () => Promise.reject(new TypeError("Failed"));
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/nicht erreichbar/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  // Only the answer to the request was lost.
  load = () =>
    Response.json({ messages: [message({}), question, unwritten], prompts: [] });
  fireEvent.click(button("Antwort neu erzeugen"));
  await act(async () => {});
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  expect(screen.queryByText(/nicht erreichbar/)).toBeNull();
});

it("goes on with an answer that was running when the page was loaded", async () => {
  saved = [message({}), question, unwritten];
  show();
  expect(button("Antwort anhalten")).toBeTruthy();
  await receive({ result: "Das Rathaus öffnet" });
  expect(screen.getByText("Das Rathaus öffnet")).toBeTruthy();
});

it("asks for the answer when nothing arrives, for example without a WebSocket", async () => {
  saved = [message({}), question, unwritten];
  vi.useFakeTimers();
  show();
  saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  const { length } = fetchMock.mock.calls;
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(fetchMock.mock.calls).toHaveLength(length);
});

it("opens links next to the page and loads and runs nothing from an answer", () => {
  saved = [
    message({
      result:
        "[Satzung](/rails/satzung.pdf) [Termin](https://rathaus.example) [Böse](javascript:alert(1)) <img src=x onerror=alert(1)> ![Karte](https://other.example/karte.png) ![Plan](data:image/png;base64,AA) Fußnote[^1]\n\n[^1]: Text",
    }),
  ];
  const { container } = show();
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: "Termin" });
  expect(link.target).toBe("_blank");
  expect(link.rel).toContain("noopener");
  // The server names its own files without itself.
  expect(
    screen.getByRole<HTMLAnchorElement>("link", { name: "Satzung" }).href,
  ).toBe("https://hermine.example/rails/satzung.pdf");
  expect(container.innerHTML).not.toContain("javascript:");
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByRole("link", { name: "Karte" })).toBeTruthy();
  // Without an address or to a place in the page, a link would open the customer's page.
  expect(container.querySelector("[href=''], [href^='#']")).toBeNull();
});

it("takes the placeholder of the page, then the one of the agent", () => {
  const agent = { inputPlaceholderDe: "Ihre Frage", inputPlaceholderEn: "Ask" };
  show(agent);
  expect(field().placeholder).toBe("Ihre Frage");
  cleanup();
  show(agent, { textInputPlaceholder: "Frag uns" });
  expect(field().placeholder).toBe("Frag uns");
  cleanup();
  show();
  expect(field().placeholder).toBe("Nachricht eingeben …");
});

/** What the ChatbotChannel of hermine.ai sends. */
const replay = async (...events: any[]) => {
  for (const event of events) {
    await act(async () =>
      event.type ? channel().stepped(event) : channel().received(event),
    );
  }
};
const step = (id: string, state: string, label: string) => ({
  type: "step",
  id,
  state,
  label,
});
const steps = () =>
  within(screen.getByRole("list", { name: "Arbeitsschritte" }))
    .getAllByRole("listitem")
    .map(
      (item) =>
        `${item.textContent}: ${within(item).getByRole("img").getAttribute("aria-label")}`,
    );
const summary = () => screen.queryByRole("button", { name: /Arbeitsschritte/ });

it("shows the recorded steps, one line for each kind, and folds them away when the text starts", async () => {
  saved = [message({}), question, unwritten];
  show();
  const events = recorded.finished;
  const next = (label: string, state: string) => {
    const end = events.findIndex(
      (event) => event.label === label && event.state === state,
    );
    return replay(...events.splice(0, end + 1));
  };

  await next("Sucht im Internet", "running");
  expect(steps()).toEqual([
    "Denkt nach: erledigt",
    "Durchsucht die Wissensdatenbank: läuft",
    "Sucht im Internet: läuft",
  ]);
  expect(summary()).toBeNull();
  expect(log().queryByText("Antwort wird erstellt …")).toBeNull();
  // The saved conversation knows nothing of the steps.
  await act(async () => channel().connected());
  expect(steps()).toHaveLength(3);

  await next("Liest eine Webseite", "done");
  // Between two steps.
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  await next("Sucht im Internet", "running");
  expect(steps()).toEqual([
    "Denkt nach: erledigt",
    "Durchsucht die Wissensdatenbank: erledigt",
    "Liest eine Webseite: erledigt",
    "Sucht im Internet: läuft",
  ]);

  await next("Durchsucht amtliche Quellen", "running");
  expect(screen.getByText("Ich sehe noch einmal nach.")).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
  const working = screen.getByRole("button", {
    name: /^läuft.*Durchsucht amtliche Quellen$/,
  });
  fireEvent.click(working);
  expect(working.getAttribute("aria-expanded")).toBe("true");
  expect(steps().at(-1)).toBe("Durchsucht amtliche Quellen: läuft");

  await replay(...events);
  expect(steps().at(-1)).toBe("Durchsucht amtliche Quellen: erledigt");
  fireEvent.click(summary()!);
  expect(screen.queryByRole("list")).toBeNull();
});

it("lets no step run on after a stop, although its end never came", async () => {
  saved = [message({}), question, unwritten];
  show();
  await replay(...recorded.stopped.slice(0, -1));
  expect(steps()).toContain("Liest eine Webseite: läuft");
  await replay(recorded.stopped.at(-1)!);
  expect(screen.getByText("Abgebrochen")).toBeTruthy();
  fireEvent.click(summary()!);
  expect(steps()).toContain("Liest eine Webseite: beendet");
  // Overtaken by the end.
  await replay(step("late", "running", "Arbeitet an der Antwort"));
  expect(steps()).toHaveLength(4);
  // It does not count for the next question either.
  respond = () => new Promise(() => {});
  ask("Und am Samstag?");
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
});

it("shows no steps as done and no sources for an answer that failed", async () => {
  saved = [message({}), question, unwritten];
  show();
  await replay(step("s1", "running", "Sucht im Internet"), {
    id: "a1",
    result: "Timeout at https://api.example",
    is_finished: true,
    has_errors: true,
  });
  expect(screen.queryByRole("list")).toBeNull();
  fireEvent.click(summary()!);
  expect(steps()).toEqual(["Sucht im Internet: beendet"]);
});

it("shows two steps of the same kind as running until both are done", async () => {
  saved = [message({}), question, unwritten];
  show();
  await replay(
    step("s1", "running", "Sucht im Internet"),
    step("s2", "running", "Sucht im Internet"),
    step("s2", "done", "Sucht im Internet"),
  );
  expect(steps()).toEqual(["Sucht im Internet: läuft"]);
  await replay(step("s1", "done", "Sucht im Internet"));
  expect(steps()).toEqual(["Sucht im Internet: erledigt"]);
});

it("ends a step without an end when the text goes on, and forgets all when the server starts again", async () => {
  saved = [message({}), question, unwritten];
  show();
  await replay(step("s1", "running", "Sucht im Internet"));
  await receive({ result: "Ab" });
  fireEvent.click(summary()!);
  expect(steps()).toEqual(["Sucht im Internet: erledigt"]);
  await replay(step("s2", "running", "Liest eine Webseite"));
  // Sent again with every step.
  await receive({ result: "Ab" });
  expect(steps()).toContain("Liest eine Webseite: läuft");

  await receive({ result: "..." });
  expect(screen.queryByRole("list")).toBeNull();
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
});

/** What a screen reader has heard, one after the other. */
const listen = () => {
  // jsdom has no layout and so no innerText.
  const { get } = Object.getOwnPropertyDescriptor(Node.prototype, "textContent")!;
  Object.defineProperty(HTMLElement.prototype, "innerText", { get, configurable: true });
  const heard: string[] = [];
  const line = screen.getByRole("log").parentElement!.querySelector("[role=status]")!;
  new MutationObserver(() => {
    if (line.textContent) heard.push(line.textContent);
  }).observe(line, { childList: true, characterData: true, subtree: true });
  return heard;
};

it("tells a screen reader each step and the complete answer, once", async () => {
  show();
  const heard = listen();
  await askAndWait();
  await replay(
    step("s1", "running", "Sucht im Internet"),
    step("s1", "done", "Sucht im Internet"),
    step("s2", "running", "Liest eine Webseite"),
  );
  await receive({ result: "Ab" });
  await receive({ result: "Ab **8**" });
  saved = [message({}), question, message({ id: "a1", result: "Ab **8** Uhr." })];
  await receive({ result: "Ab **8** Uhr.", is_finished: true });
  await act(async () => channel().connected());
  expect(heard).toEqual([
    "Antwort wird erstellt …",
    "Sucht im Internet",
    "Liest eine Webseite",
    "Assistent: Ab 8 Uhr.",
  ]);
});

it("tells a screen reader each failure, also the same one again", async () => {
  saved = [message({}), question, failed];
  show();
  const heard = listen();
  for (let tries = 0; tries < 2; tries++) {
    fireEvent.click(button("Erneut versuchen"));
    await act(async () => {});
    await receive({ ...failed });
  }
  const failure = "Die Antwort konnte nicht erstellt werden.";
  expect(heard).toEqual([
    "Antwort wird erstellt …",
    failure,
    "Antwort wird erstellt …",
    failure,
  ]);
});

it("tells a screen reader an answer although the reply to the request was lost", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  const loadSaved = load;
  const offline = () => Promise.reject(new TypeError("Failed"));
  show();
  const heard = listen();

  respond = load = offline;
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/nicht erreichbar/);
  // It was written all the same.
  await receive({ result: "Um 8.", is_finished: true });

  ask("Und am Samstag?");
  await vi.waitFor(() => expect(screen.queryByText("Und am Samstag?", { selector: "p" })).toBeNull());
  const next = message({ id: "q2", message_type: "user", result: "Und am Samstag?" });
  saved = [...saved, next, message({ id: "a2", result: "...", is_finished: false })];
  load = loadSaved;
  await act(async () => channel().connected());
  await receive({ id: "a2", result: "Nie.", is_finished: true });

  load = offline;
  ask("Und am Sonntag?");
  await vi.waitFor(() =>
    expect(screen.queryByText("Und am Sonntag?", { selector: "p" })).toBeNull(),
  );
  // This time the answer is complete when the connection is back.
  saved = [
    ...saved,
    message({ id: "q3", message_type: "user", result: "Und am Sonntag?" }),
    message({ id: "a3", result: "Auch nicht." }),
  ];
  load = loadSaved;
  await act(async () => channel().connected());
  // The text of a call has been heard.
  saved = [...saved, message({ id: "c1", result: "Guten Tag.", voice_session_id: "7" })];
  await act(async () => channel().connected());
  expect(heard).toEqual([
    "Antwort wird erstellt …",
    "Assistent: Um 8.",
    "Antwort wird erstellt …",
    "Antwort wird erstellt …",
    "Assistent: Nie.",
    "Antwort wird erstellt …",
    "Assistent: Auch nicht.",
  ]);
});

it("does not read the last answer out again when a question is refused", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  saved = [message({}), question, last];
  show();
  const heard = listen();
  respond = () => status(404);
  ask("Und am Samstag?");
  await screen.findByText(/konnte nicht gesendet werden/);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/konnte nicht neu erzeugt werden/);
  expect(heard).toEqual(["Antwort wird erstellt …", "Antwort wird erstellt …"]);
});

it("lets a step that is done run again", async () => {
  saved = [message({}), question, unwritten];
  show();
  await replay(
    step("s1", "running", "Sucht im Internet"),
    step("s1", "done", "Sucht im Internet"),
  );
  expect(steps()).toEqual(["Sucht im Internet: erledigt"]);
  await replay(step("s1", "running", "Sucht im Internet"));
  expect(steps()).toEqual(["Sucht im Internet: läuft"]);
});

it("shows a step that is faster than the saved conversation", async () => {
  load = () => new Promise(() => {});
  show();
  await askAndWait();
  await replay(step("s1", "running", "Sucht im Internet"));
  expect(steps()).toEqual(["Sucht im Internet: läuft"]);
});

it("starts without steps when the answer is created again, and keeps them if that fails", async () => {
  saved = [message({}), question, unwritten];
  show();
  await replay(step("s1", "done", "Denkt nach"), answered);
  saved = [message({}), question, answered];
  vi.spyOn(console, "error").mockImplementation(() => {});
  respond = () => status(402);
  fireEvent.click(button("Antwort neu erzeugen"));
  expect(summary()).toBeNull();
  await screen.findByText(/keine weiteren Fragen/);
  expect(summary()).toBeTruthy();

  respond = () => Response.json({ status: "ok" });
  fireEvent.click(button("Antwort neu erzeugen"));
  await replay(step("s2", "running", "Sucht im Internet"));
  expect(steps()).toEqual(["Sucht im Internet: läuft"]);
});

/** The recorder of the browser, and a microphone that the visitor allows or not. */
const microphone = (error?: string) => {
  const track = { stop: vi.fn() };
  const getUserMedia = vi.fn(async () => {
    if (error) throw new DOMException("", error);
    return { getTracks: () => [track] };
  });
  vi.stubGlobal("navigator", {
    language: "de-DE",
    mediaDevices: { getUserMedia },
  });
  class Recorder {
    static isTypeSupported = (type: string) => type === "audio/mp4";
    mimeType = "audio/mp4";
    ondataavailable?: (event: { data: Blob }) => void;
    onstop?: () => void;
    constructor(readonly stream: MediaStream) {}
    start() {}
    stop() {
      this.ondataavailable?.({ data: new Blob(["sound"]) });
      this.onstop?.();
    }
  }
  vi.stubGlobal("MediaRecorder", Recorder);
  return { track, getUserMedia };
};
const voice = { call: false, dictation: false, readAloud: false };
const dictating = { voice: { ...voice, dictation: true } };
const click = (target: string | HTMLElement) =>
  act(async () => {
    fireEvent.click(typeof target === "string" ? button(target) : target);
  });
const seconds = (count: number) =>
  act(() => vi.advanceTimersByTimeAsync(count * 1000));

it("offers no dictation if the agent does not allow it or the browser cannot record", () => {
  microphone();
  for (const conversation of [{}, { voice }]) {
    show(conversation);
    expect(screen.queryByRole("button", { name: "Diktieren" })).toBeNull();
    cleanup();
  }
  show(dictating, {}, false);
  expect(screen.queryByRole("button", { name: "Diktieren" })).toBeNull();
  cleanup();
  vi.stubGlobal("navigator", { language: "de-DE" });
  show(dictating);
  expect(screen.queryByRole("button", { name: "Diktieren" })).toBeNull();
});

it("puts dictated text behind what is in the field and sends nothing", async () => {
  vi.useFakeTimers();
  const { track, getUserMedia } = microphone();
  let done = false;
  respond = (path) =>
    path.endsWith("/generate_stt")
      ? Response.json({ status: "processing", job_id: "stt_1" })
      : Response.json(
          done
            ? { status: "completed", text: "wann ist offen?" }
            : { status: "processing" },
        );
  show(dictating);
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.change(field(), { target: { value: "Guten Tag, " } });
  await click("Diktieren");
  expect(screen.getByText(/Ich höre zu/)).toBeTruthy();
  await click("Aufnahme beenden");
  expect(track.stop).toHaveBeenCalled();
  expect(screen.getByText(/in Text umgewandelt/)).toBeTruthy();
  // The rest of the message is still to come.
  fireEvent.keyDown(field(), { key: "Enter" });
  await click("Senden");
  expect(requests("POST")).toHaveLength(1);

  const [url, { body, headers }] = requests("POST")[0];
  expect(url).toBe("https://hermine.example/conversations/1/generate_stt");
  expect((headers as Headers).get("X-Conversation-Token")).toBe("token");
  // The browser adds the one of the form, with its boundary.
  expect((headers as Headers).get("Content-Type")).toBeNull();
  const file = (body as FormData).get("audio_file") as File;
  expect(file.type).toBe("audio/mp4");
  expect(file.name).toMatch(/\.mp4$/);

  await seconds(2);
  expect(field().value).toBe("Guten Tag, ");
  done = true;
  await seconds(1);
  expect(field().value).toBe("Guten Tag, wann ist offen?");
  expect(fetchMock.mock.lastCall![0]).toContain("/stt_status?job_id=stt_1");
  expect(requests("POST")).toHaveLength(1);
  expect(screen.queryByText(/in Text umgewandelt/)).toBeNull();
  expect(screen.getByText(/Bitte prüfen/)).toBeTruthy();
  fireEvent.change(field(), { target: { value: "Wann ist offen?" } });
  expect(screen.queryByText(/Bitte prüfen/)).toBeNull();
});

it("asks for the microphone again when the visitor has not answered the browser", async () => {
  const { getUserMedia } = microphone();
  getUserMedia.mockImplementationOnce(() => new Promise(() => {}));
  show(dictating);
  await click("Diktieren");
  expect(screen.getByText(/Bitte erlauben Sie/)).toBeTruthy();
  await click("Diktieren");
  expect(screen.getByText(/Ich höre zu/)).toBeTruthy();
  expect(screen.queryByText(/Bitte erlauben Sie/)).toBeNull();
});

it("does not send while it records, and discards only the recording", async () => {
  const { track } = microphone();
  saved = [message({}), question, unwritten];
  show(dictating);
  await click("Diktieren");
  // Next to the check it would look as if it ends the recording.
  expect(screen.queryByRole("button", { name: "Antwort anhalten" })).toBeNull();
  const onKeyDown = vi.fn();
  document.addEventListener("keydown", onKeyDown);
  // Closes the suggestions of an input method.
  fireEvent.keyDown(button("Aufnahme beenden"), { key: "Escape", isComposing: true });
  expect(track.stop).not.toHaveBeenCalled();
  onKeyDown.mockClear();
  fireEvent.keyDown(button("Aufnahme beenden"), { key: "Escape" });
  document.removeEventListener("keydown", onKeyDown);
  await act(async () => {});
  expect(onKeyDown).not.toHaveBeenCalled();
  expect(track.stop).toHaveBeenCalled();
  expect(button("Diktieren")).toBeTruthy();
  expect(button("Antwort anhalten")).toBeTruthy();
  // A phone has no Escape.
  await click("Diktieren");
  await click("Aufnahme verwerfen");
  expect(track.stop).toHaveBeenCalledTimes(2);
  expect(button("Diktieren")).toBeTruthy();
  expect(requests("POST")).toHaveLength(0);
});

it("says so when the microphone is refused or missing, and lets the visitor try again", async () => {
  microphone("NotAllowedError");
  show(dictating);
  await click("Diktieren");
  expect(screen.getByText(/nicht freigegeben/)).toBeTruthy();

  microphone("NotFoundError");
  await click("Diktieren");
  expect(screen.getByText(/kein Mikrofon gefunden/)).toBeTruthy();
  expect(requests("POST")).toHaveLength(0);
  // Writing still works.
  await askAndWait();
  expect(screen.queryByText(/kein Mikrofon gefunden/)).toBeNull();
});

it.each([
  ["a limit refuses it", 422, "", 0, /nicht möglich/],
  ["the server has failed", 200, "failed", 1, /nicht in Text umgewandelt/],
  ["nothing was understood", 200, "completed", 1, /nichts verstanden/],
  ["the server never finishes", 200, "processing", 121, /nicht in Text umgewandelt/],
])("says so when %s", async (_, code, state, wait, hint) => {
  vi.useFakeTimers();
  microphone();
  respond = (path) =>
    path.endsWith("/generate_stt")
      ? Response.json({ job_id: "stt_1" }, { status: code })
      : Response.json({ status: state, text: " ", error: "Provider: 500" });
  show(dictating);
  await click("Diktieren");
  await click("Aufnahme beenden");
  await seconds(wait);
  expect(screen.getByText(hint)).toBeTruthy();
  expect(screen.queryByText(/Provider/)).toBeNull();
  expect(button("Diktieren")).toBeTruthy();
  const { length } = fetchMock.mock.calls;
  await seconds(10);
  expect(fetchMock.mock.calls).toHaveLength(length);
});

it("gets the text although a few requests for it fail", async () => {
  vi.useFakeTimers();
  microphone();
  let asked = 0;
  respond = (path) => {
    if (path.endsWith("/generate_stt")) return Response.json({ job_id: "1" });
    if (++asked < 4) throw new TypeError("offline");
    return Response.json({ status: "completed", text: "Hallo" });
  };
  show(dictating);
  await click("Diktieren");
  await click("Aufnahme beenden");
  await seconds(4);
  expect(field().value).toBe("Hallo");
});

it("ends a recording after 5 minutes, and discards it when the chat is closed", async () => {
  vi.useFakeTimers();
  const { track } = microphone();
  show(dictating);
  await click("Diktieren");
  await seconds(5 * 60);
  expect(requests("POST")).toHaveLength(1);
  cleanup();

  fetchMock.mockClear();
  track.stop.mockClear();
  const { close, reopen } = show(dictating);
  await click("Diktieren");
  close();
  await seconds(1);
  expect(track.stop).toHaveBeenCalled();
  expect(requests("POST")).toHaveLength(0);
  reopen();
  await click("Diktieren");
  expect(screen.getByText(/Ich höre zu/)).toBeTruthy();
});

it("finishes a recording when the visitor calls, and keeps its text for later", async () => {
  vi.useFakeTimers();
  microphone();
  respond = (path) =>
    Response.json(
      path.endsWith("/generate_stt")
        ? { job_id: "1" }
        : { status: "completed", text: "Hallo" },
    );
  const { call, reopen } = show(dictating);
  await click("Diktieren");
  call();
  await seconds(1);
  reopen();
  expect(field().value).toBe("Hallo");
});

it("does not keep the microphone when the chat is closed before the visitor allows it", async () => {
  const { track } = microphone();
  show(dictating);
  fireEvent.click(button("Diktieren"));
  cleanup();
  await vi.waitFor(() => expect(track.stop).toHaveBeenCalled());
});

/** The Web Audio of the browser. */
const loudspeaker = () => {
  const sounds: { onended?: () => void; start: Mock }[] = [];
  const contexts: { close: Mock }[] = [];
  vi.stubGlobal(
    "AudioContext",
    class {
      destination = {};
      resume = vi.fn(async () => {});
      close = vi.fn(async () => {});
      decodeAudioData = vi.fn(async (bytes: ArrayBuffer) => bytes);
      constructor() {
        contexts.push(this);
      }
      createBufferSource() {
        const sound = { connect: vi.fn(), start: vi.fn() };
        sounds.push(sound);
        return sound;
      }
    },
  );
  return { sounds, contexts };
};
const reading = { voice: { ...voice, readAloud: true } };
const answers = () => {
  saved = [
    message({}),
    question,
    message({ id: "a1", result: "Ab 8 Uhr." }),
    { ...question, id: "q2" },
    message({ id: "a2", result: "Um 8." }),
  ];
};

it("offers to read answers aloud only if the agent allows it, and not the welcome", () => {
  loudspeaker();
  answers();
  const buttons = () => screen.queryAllByRole("button", { name: "Antwort vorlesen" });
  show({ voice });
  expect(buttons()).toHaveLength(0);
  cleanup();
  show();
  expect(buttons()).toHaveLength(0);
  cleanup();
  show(reading, {}, false);
  expect(buttons()).toHaveLength(0);
  cleanup();
  show(reading);
  expect(buttons()).toHaveLength(2);
});

it("reads one answer at a time, until its end or a click", async () => {
  vi.useFakeTimers();
  const { sounds, contexts } = loudspeaker();
  const audioSession = { type: "ambient" };
  vi.stubGlobal("navigator", { language: "de-DE", audioSession });
  answers();
  let ready = false;
  respond = (path) =>
    path.endsWith("/tts_audio")
      ? new Response("ID3")
      : Response.json({ status: ready ? "ready" : "generating" });
  show(reading);
  const [first, second] = screen.getAllByRole("button", {
    name: "Antwort vorlesen",
  });
  await click(first);
  expect(screen.getByText(/wird vorbereitet/)).toBeTruthy();
  const [url, { headers }] = requests("POST")[0];
  expect(url).toBe(
    "https://hermine.example/conversations/1/messages/a1/generate_tts",
  );
  expect((headers as Headers).get("X-Agent-Slug")).toBe("agent");
  await seconds(2);
  expect(sounds).toHaveLength(0);
  ready = true;
  await seconds(1);
  expect(sounds).toHaveLength(1);
  expect(sounds[0].start).toHaveBeenCalled();
  // An iPhone in silent mode would play nothing.
  expect(audioSession.type).toBe("playback");
  const [audio, init] = fetchMock.mock.lastCall!;
  expect(audio).toMatch(/\/messages\/a1\/tts_audio$/);
  expect((init.headers as Headers).get("X-Conversation-Token")).toBe("token");
  expect(screen.queryByText(/wird vorbereitet/)).toBeNull();

  await click(second);
  expect(contexts[0].close).toHaveBeenCalled();
  expect(sounds).toHaveLength(2);
  await act(async () => sounds[1].onended!());
  expect(contexts[1].close).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Vorlesen beenden" })).toBeNull();

  await click(first);
  await click("Vorlesen beenden");
  expect(contexts[2].close).toHaveBeenCalled();
  expect(audioSession.type).toBe("ambient");
});

it("stops reading when the chat is closed, the answer is written again or the visitor calls or dictates", async () => {
  const { contexts } = loudspeaker();
  microphone();
  answers();
  respond = () => Response.json({ status: "ready" });
  let view: ReturnType<typeof show>;
  const start = async () => {
    view = show({ voice: { ...voice, readAloud: true, dictation: true } });
    await click(
      screen.getAllByRole("button", { name: "Antwort vorlesen" }).at(-1)!,
    );
    expect(button("Vorlesen beenden")).toBeTruthy();
    expect(contexts.at(-1)!.close).not.toHaveBeenCalled();
  };
  for (const stop of [
    async () => cleanup(),
    async () => view.call(),
    () => click("Antwort neu erzeugen"),
    () => click("Diktieren"),
  ]) {
    await start();
    await stop();
    expect(contexts.at(-1)!.close).toHaveBeenCalled();
    cleanup();
  }
});

it.each([
  ["the server never finishes", "generating", 200, 91, /nicht vorgelesen werden. Bitte/],
  ["a limit refuses it", "", 422, 0, /zurzeit nicht vorgelesen/],
  ["too many ask", "", 429, 0, /zu viele Anfragen/],
])("says so when an answer cannot be read because %s", async (_, state, code, wait, hint) => {
  vi.useFakeTimers();
  const { contexts } = loudspeaker();
  saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  respond = () => Response.json({ status: state }, { status: code });
  show(reading);
  await click("Antwort vorlesen");
  await seconds(wait);
  expect(screen.getByText(hint)).toBeTruthy();
  expect(button("Antwort vorlesen")).toBeTruthy();
  expect(contexts[0].close).toHaveBeenCalled();
  const { length } = fetchMock.mock.calls;
  await seconds(10);
  expect(fetchMock.mock.calls).toHaveLength(length);
});

it("does not move whoever has scrolled up to read when reading aloud goes on", async () => {
  loudspeaker();
  const answer = message({ id: "a1", result: "Ab 8 Uhr." });
  saved = [message({}), question, answer, { ...question, id: "q2" }];
  respond = () => Response.json({ status: "ready" });
  show(reading);
  const log = screen.getByRole("log");
  Object.defineProperty(log, "scrollHeight", { value: 2000 });
  fireEvent.scroll(log, { target: { scrollTop: 100 } });
  await click("Antwort vorlesen");
  expect(button("Vorlesen beenden")).toBeTruthy();
  expect(log.scrollTop).toBe(100);
  // At the end, what is said below the answer has to be seen.
  fireEvent.scroll(log, { target: { scrollTop: 1990 } });
  await click("Vorlesen beenden");
  expect(log.scrollTop).toBe(2000);
});

it("does not listen to the answer it reads aloud", async () => {
  const { sounds } = loudspeaker();
  const { track, getUserMedia } = microphone();
  let allow = () => {};
  const allowed = new Promise<void>((resolve) => (allow = resolve));
  getUserMedia.mockImplementationOnce(async () => {
    await allowed;
    return { getTracks: () => [track] };
  });
  saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  respond = () => Response.json({ status: "ready", job_id: "1" });
  show({ voice: { ...voice, readAloud: true, dictation: true } });
  // The browser still asks for the microphone.
  await click("Diktieren");
  await click("Antwort vorlesen");
  await act(async () => allow());
  expect(track.stop).toHaveBeenCalled();
  expect(screen.queryByText(/Ich höre zu/)).toBeNull();
  await click("Vorlesen beenden");

  await click("Diktieren");
  expect(screen.getByText(/Ich höre zu/)).toBeTruthy();
  await click("Antwort vorlesen");
  expect(track.stop).toHaveBeenCalledTimes(2);
  // What was said until then is not lost.
  expect(screen.getByText(/in Text umgewandelt/)).toBeTruthy();
  expect(sounds).toHaveLength(2);
});
