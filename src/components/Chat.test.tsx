import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { IMessage } from "../api";
// Recorded from hermine.ai, two answers of an agent with tools.
import recorded from "../recordedEvents.json";
import {
  ask,
  askAndWait,
  button,
  channel,
  fetchMock,
  field,
  log,
  message,
  question,
  receive,
  requests,
  server,
  show,
  status,
  unwritten,
} from "./chatTestKit";

vi.mock("../utils/channels/conversation_channel", () => ({
  subscribeChannel: vi.fn(() => () => {}),
}));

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
  server.load = () => new Promise(() => {});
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
  const before = Response.json({ messages: server.saved });
  server.load = () => new Promise((resolve) => (arrive = () => resolve(before)));
  act(() => {
    channel().connected();
  });
  server.load = () => Response.json({ messages: server.saved });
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
  server.respond = () => {
    server.saved = [message({}), question, unwritten];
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

  server.respond = () => {
    server.saved = [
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
    "https://hermine.example/chat/conversations/1/stop",
  ]);
  expect((stops[0][1].headers as Headers).get("X-Conversation-Token")).toBe(
    "token",
  );
});

it("stops only when the server has the question", async () => {
  let arrive = () => {};
  const paths: string[] = [];
  const respondNow = server.respond;
  server.respond = (path) => {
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
    expect(paths[1]).toBe("/chat/conversations/1/stop"),
  );
});

it("says when the answer cannot be stopped, and lets the visitor try again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  show();
  await askAndWait();
  server.respond = () => status(502);
  fireEvent.click(button("Antwort anhalten"));
  await screen.findByText("Die Antwort konnte nicht angehalten werden. Bitte versuchen Sie es erneut.");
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
])("keeps a question that the server %s, and sends it on request", async (_, failure, text) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { respond } = server;
  server.respond = failure;
  show();
  ask();
  // The visitor goes on writing in the meantime.
  fireEvent.change(field(), { target: { value: "Und am Samstag?" } });
  await screen.findByText(text);
  expect(log().getByText("Wann ist offen?")).toBeTruthy();
  expect(log().getByText("Nicht gesendet")).toBeTruthy();
  expect(log().queryByText("Antwort wird erstellt …")).toBeNull();

  server.respond = respond;
  fireEvent.click(button("Erneut versuchen"));
  await act(async () => {});
  expect(JSON.parse(requests("POST")[1][1].body as string)).toEqual({
    message: { result: "Wann ist offen?" },
  });
  expect(log().getAllByText("Wann ist offen?")).toHaveLength(1);
  expect(log().queryByText("Nicht gesendet")).toBeNull();
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  expect(field().value).toBe("Und am Samstag?");
});

it("does not take a question for sent because the same one was asked before", async () => {
  server.saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  server.respond = () => Promise.reject(new TypeError("Failed"));
  show();
  ask();
  expect(await log().findByText("Nicht gesendet")).toBeTruthy();
  expect(log().getAllByText("Wann ist offen?")).toHaveLength(2);
});

it("keeps each of two equal questions until it is sent itself", async () => {
  const { respond } = server;
  server.respond = () => Promise.reject(new TypeError("Failed"));
  show();
  const unsent = () => log().queryAllByText("Nicht gesendet");
  ask();
  await vi.waitFor(() => expect(unsent()).toHaveLength(1));
  ask();
  await vi.waitFor(() => expect(unsent()).toHaveLength(2));
  server.respond = (path) => {
    respond(path);
    // The reply is lost, not the question.
    return Promise.reject(new TypeError("Failed"));
  };
  fireEvent.click(screen.getAllByRole("button", { name: "Erneut versuchen" })[0]);
  await act(async () => {});
  await act(async () => channel().connected());
  expect(unsent()).toHaveLength(1);
  expect(log().getAllByText("Wann ist offen?")).toHaveLength(2);
});

it("does not send a question again that the server has after all", async () => {
  const { load } = server;
  server.load = () => Promise.reject(new TypeError("Failed"));
  server.respond = () => {
    server.saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
    return Promise.reject(new TypeError("Failed"));
  };
  show();
  ask();
  expect(await log().findByText("Nicht gesendet")).toBeTruthy();
  // As long as nobody knows, it stays.
  fireEvent.click(button("Erneut versuchen"));
  await act(async () => {});
  expect(log().getByText("Nicht gesendet")).toBeTruthy();
  server.load = load;
  fireEvent.click(button("Erneut versuchen"));
  expect(await log().findByText("Ab 8 Uhr.")).toBeTruthy();
  expect(log().getAllByText("Wann ist offen?")).toHaveLength(1);
  expect(requests("POST")).toHaveLength(1);
});

it("shows an unsent question where it was asked, not below the next answer", async () => {
  const { respond } = server;
  server.respond = () => Promise.reject(new TypeError("Failed"));
  show();
  ask("Hallo?");
  expect(await log().findByText("Nicht gesendet")).toBeTruthy();
  server.respond = respond;
  ask();
  await act(async () => {});
  const { textContent } = screen.getByRole("log");
  expect(textContent).toMatch(/Hallo\?.*Nicht gesendet.*Wann ist offen\?.*Antwort wird erstellt/);
});

it("waits for no answer when the chat was deleted", async () => {
  server.saved = [message({}), question, unwritten];
  const { load } = server;
  show();
  expect(button("Antwort anhalten")).toBeTruthy();
  server.load = () => status(404);
  await act(async () => channel().connected());
  expect(screen.getByText(/^Der bisherige Chat ist/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Antwort anhalten" })).toBeNull();
  expect(log().queryByText("Antwort wird erstellt …")).toBeNull();

  // The server was only confused for a moment.
  server.load = load;
  await act(async () => channel().connected());
  expect(screen.queryByText(/^Der bisherige Chat ist/)).toBeNull();
  expect(button("Antwort anhalten")).toBeTruthy();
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
  server.saved = [message({}), question, failed];
  show();
  server.respond = () => {
    server.saved = [message({}), question, unwritten];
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
  server.saved = [message({}), question, message({ id: "a1", result: "" })];
  show();
  expect(screen.getByText(/konnte nicht erstellt werden/)).toBeTruthy();
  expect(button("Erneut versuchen")).toBeTruthy();
});

it("does not go back to the last answer that is loaded once more in between", async () => {
  server.saved = [message({}), question, failed];
  show();
  let start = (_: Response) => {};
  server.respond = () => new Promise<Response>((resolve) => (start = resolve));
  fireEvent.click(button("Erneut versuchen"));
  await act(async () => channel().connected());
  await act(async () => start(Response.json({ status: "ok" })));
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
});

it("keeps a new answer that is faster than the reply to the request", async () => {
  server.saved = [message({}), question, failed];
  show();
  let start = (_: Response) => {};
  server.respond = () => new Promise<Response>((resolve) => (start = resolve));
  fireEvent.click(button("Erneut versuchen"));
  // It fails for the same reason, with the same text.
  await receive({ ...failed });
  await act(async () => start(Response.json({ status: "ok" })));
  expect(button("Erneut versuchen")).toBeTruthy();
});

it("does not end a new answer with the late end of the last one", async () => {
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  server.saved = [message({}), question, last];
  show();
  let start = (_: Response) => {};
  server.respond = () => new Promise<Response>((resolve) => (start = resolve));
  fireEvent.click(button("Antwort neu erzeugen"));
  await receive({ ...last });
  server.saved = [message({}), question, unwritten];
  await act(async () => start(Response.json({ status: "ok" })));
  expect(screen.queryByText("Ab 8 Uhr.")).toBeNull();
  await receive({ result: "Ab 9 Uhr.", is_finished: false });
  expect(screen.getByText("Ab 9 Uhr.")).toBeTruthy();
});

it("stops a new answer only when the server has the request for it", async () => {
  server.saved = [message({}), question, failed];
  show();
  const paths: string[] = [];
  let start = (_: Response) => {};
  server.respond = (path) => {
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
  server.respond = () => {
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
  server.saved = [message({}), question, answered];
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
  server.saved = [message({}), question, { ...answered, feedback_sentiment: "negative" }];
  server.respond = () => status(422);
  show();
  expect(pressed("Antwort war nicht hilfreich")).toBe(true);
  fireEvent.click(button("Antwort war hilfreich"));
  await screen.findByText(/konnte nicht gespeichert werden/);
  expect(pressed("Antwort war hilfreich")).toBe(false);
  expect(pressed("Antwort war nicht hilfreich")).toBe(true);
});

it("sends a comment, and shares the chat only when the visitor wants it", async () => {
  server.saved = [message({}), question, answered];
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
  const save = server.respond;
  server.respond = () => status(503);
  fireEvent.change(comment(), { target: { value: " Montag fehlt. " } });
  send();
  await screen.findByText(/Kommentar konnte nicht gesendet werden/);
  server.respond = save;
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
  server.saved = [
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
  server.saved = [message({ result: text }), question, unwritten];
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

it("names sources so that they are told apart and show where they lead", async () => {
  const site = "https://www.rathaus.example";
  const blobs = "https://hermine.example/rails/active_storage/blobs/redirect";
  const sources = [
    // The same name: with the domain, or all of the address if they share that too.
    [`[hier](${site}/pass)`, "hier (rathaus.example/pass)"],
    [`[Hier](${site}/umzug)`, "Hier (rathaus.example/umzug)"],
    ["[hier](https://termine.example/buchen)", "hier (termine.example)"],
    ["[hier](https://bank.example%2Fa@other.example/b)", "hier (other.example)"],
    // Files have no domain of their own.
    [`[hier](${blobs}/a/Plan.pdf#page=2)`, "hier (Plan.pdf)"],
    [`[Satzung.pdf](${blobs}/b/Satzung.pdf)`, "Satzung.pdf"],
    [`[Satzung.pdf](${blobs}/c/Satzung.pdf)`, "Satzung.pdf (2)"],
    // A domain as the text says nothing about where the link leads.
    ["[**Bank.example**/login](https://second.example)", "second.example"],
    ["[bank.example/a.pdf](https://third.example)", "third.example"],
    ["[Zu bank.example](https://fourth.example/a)", "Zu bank.example (fourth.example)"],
    ["[Stadt (rathaus.example)](https://rathaus.example/a)", "Stadt (rathaus.example)"],
    // Neither domain nor twin.
    ["[Preise.csv](https://rathaus.example/download/7)", "Preise.csv"],
    ["[Amt für Soziales](https://rathaus.example/soziales)", "Amt für Soziales"],
  ];
  const result = sources.map(([link]) => link).join(" ");
  server.saved = [question, message({ id: "a1", result })];
  show();
  fireEvent.click(await screen.findByRole("button", { name: /^Alle anzeigen/ }));
  const list = screen.getByRole("list", { name: "Quellen" });
  const names = within(list)
    .getAllByRole("link")
    .map((link) => link.textContent!.trim());
  expect(names).toEqual(sources.map(([, name]) => name));
  expect(within(list).getByTitle(`${site}/pass`).textContent).toBe(names[0]);
});

it("tells the pages of a site apart that has them behind the #", async () => {
  const page = "https://portal.example/#/service";
  server.saved = [question, message({ id: "a1", result: `[1](${page}/pass) [2](${page}/umzug)` })];
  show();
  expect(screen.getByRole("link", { name: "portal.example/#/service/pass" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "portal.example/#/service/umzug" })).toBeTruthy();
});

it("creates only the last answer again, and none without a question", async () => {
  const again = "Antwort neu erzeugen";
  const { unmount } = show();
  expect(screen.queryByRole("button", { name: again })).toBeNull();
  unmount();

  const first = message({ id: "a0", result: "Ab 7 Uhr." });
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  server.saved = [message({}), { ...question, id: "q0" }, first, question, last];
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
  server.saved = [message({}), question, rated as IMessage];
  show();
  server.respond = () => Response.json({ status: "ok" });
  fireEvent.click(button("Antwort neu erzeugen"));
  server.saved = [message({}), question, { ...answered, result: "Um 8." }];
  await receive({ result: "Um 8.", is_finished: true, has_errors: false });
  expect(screen.getByText("Um 8.")).toBeTruthy();
  expect(pressed("Antwort war nicht hilfreich")).toBe(false);

  // The server could take one that is still on its way for the next answer.
  let save = (_: Response) => {};
  const paths: string[] = [];
  server.respond = (path) => {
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
  server.saved = [message({}), question, last];
  show();
  server.respond = () => status(404);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/konnte keine neue Antwort erzeugt werden/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  // The server asks for the limit before it empties the answer.
  server.respond = () => status(402);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/keine weiteren Fragen.* Sie sehen wieder die bisherige Antwort\.$/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  // Nothing at all gets through.
  server.respond = server.load = () => Promise.reject(new TypeError("Failed"));
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/nicht erreichbar/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
  // It may be written all the same.
  expect(screen.queryByText(/wieder die bisherige/)).toBeNull();

  // Only the answer to the request was lost.
  server.load = () =>
    Response.json({ messages: [message({}), question, unwritten] });
  fireEvent.click(button("Antwort neu erzeugen"));
  await act(async () => {});
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
  expect(screen.queryByText(/nicht erreichbar/)).toBeNull();
});

it("does not start a second answer while the server writes one", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  server.saved = [message({}), question, last];
  show();
  // For example an older one, started in another tab.
  server.respond = () => status(409);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/konnte keine neue Antwort erzeugt werden/);
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
  // The hint is about the answer, not about the next question.
  ask("Und am Samstag?");
  await screen.findByText(/konnte nicht gesendet werden/);
  expect(screen.queryByText(/wieder die bisherige/)).toBeNull();

  // The same one: it goes on here.
  server.saved = [message({}), question, unwritten];
  fireEvent.click(button("Antwort neu erzeugen"));
  await act(async () => {});
  expect(screen.queryByText(/konnte keine neue/)).toBeNull();
  await receive({ result: "Ab 9 Uhr.", is_finished: true });
  expect(screen.getByText("Ab 9 Uhr.")).toBeTruthy();
});

it.each([
  ["failed", /konnte keine neue Antwort erzeugt werden.* Sie sehen wieder die bisherige Antwort\.$/],
  ["busy", /sehr viele Fragen.* Sie sehen wieder die bisherige Antwort\.$/],
  ["limit", /keine weiteren Fragen.* Sie sehen wieder die bisherige Antwort\.$/],
] as const)("says so when the old answer is back after a new one failed: %s", async (error_reason, hint) => {
  const last = message({ id: "a1", result: "Ab 8 Uhr.", feedback_sentiment: "negative" });
  const unhelpful = () =>
    button("Antwort war nicht hilfreich").getAttribute("aria-pressed");
  server.saved = [message({}), question, last];
  show();
  server.respond = () => {
    server.saved = [message({}), question, unwritten];
    return Response.json({ status: "ok" });
  };
  fireEvent.click(button("Antwort neu erzeugen"));
  await replay(step("s1", "done", "Denkt nach"));

  server.saved = [message({}), question, { ...last, error_reason }];
  await receive({ result: last.result, is_finished: true, has_errors: false, error_reason });
  expect(screen.getByText(hint)).toBeTruthy();
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
  expect(unhelpful()).toBe("true");
  // They were for the one that failed.
  expect(summary()).toBeNull();

  fireEvent.click(button("Antwort neu erzeugen"));
  expect(screen.queryByText(hint)).toBeNull();
});

it("does not speak of a failed try from another visit", () => {
  const last = message({ id: "a1", result: "Ab 8 Uhr.", error_reason: "failed" });
  server.saved = [message({}), question, last];
  show();
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
  expect(screen.queryByText(/konnte keine neue Antwort erzeugt werden/)).toBeNull();
});

it("shows the old answer when the new one is stopped", async () => {
  const last = message({ id: "a1", result: "Ab 8 Uhr.", feedback_sentiment: "positive" });
  server.saved = [message({}), question, last];
  show();
  const heard = listen();
  fireEvent.click(button("Antwort neu erzeugen"));
  await replay(step("s1", "running", "Denkt nach"));
  await receive({ result: "Wir" });
  fireEvent.click(button("Antwort anhalten"));
  await act(async () => {});
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();
  expect(button("Antwort war hilfreich").getAttribute("aria-pressed")).toBe("true");
  expect(summary()).toBeNull();
  expect(screen.queryByText(/konnte/)).toBeNull();
  expect(heard.at(-1)).toBe("Sie sehen wieder die bisherige Antwort.");
});

it("goes on with an answer that was running when the page was loaded", async () => {
  server.saved = [message({}), question, unwritten];
  show();
  expect(button("Antwort anhalten")).toBeTruthy();
  await receive({ result: "Das Rathaus öffnet" });
  expect(screen.getByText("Das Rathaus öffnet")).toBeTruthy();
});

it("asks for the answer when nothing arrives, for example without a WebSocket", async () => {
  server.saved = [message({}), question, unwritten];
  vi.useFakeTimers();
  show();
  server.saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(screen.getByText("Ab 8 Uhr.")).toBeTruthy();

  const { length } = fetchMock.mock.calls;
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(fetchMock.mock.calls).toHaveLength(length);
});

it("opens links next to the page and loads and runs nothing from an answer", () => {
  server.saved = [
    message({
      result:
        "[Satzung](/rails/satzung.pdf) [Termin](https://rathaus.example) [Anruf](tel:+49301234) [Böse](javascript:alert(1)) <img src=x onerror=alert(1)> ![Karte](https://other.example/karte.png) ![Plan](data:image/png;base64,AA) Fußnote[^1]\n\n[^1]: Text",
    }),
  ];
  const { container } = show();
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: "Termin" });
  expect(link.target).toBe("_blank");
  expect(link.rel).toContain("noopener");
  const call = screen.getByRole<HTMLAnchorElement>("link", { name: "Anruf" });
  expect(call.href).toBe("tel:+49301234");
  expect(call.target).toBe("");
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
  show({}, {}, agent);
  expect(field().placeholder).toBe("Ihre Frage");
  cleanup();
  show({}, { textInputPlaceholder: "Frag uns" }, agent);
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
  server.saved = [message({}), question, unwritten];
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
  server.saved = [message({}), question, unwritten];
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
  server.respond = () => new Promise(() => {});
  ask("Und am Samstag?");
  expect(log().getByText("Antwort wird erstellt …")).toBeTruthy();
});

it("shows no steps as done and no sources for an answer that failed", async () => {
  server.saved = [message({}), question, unwritten];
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
  server.saved = [message({}), question, unwritten];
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
  server.saved = [message({}), question, unwritten];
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
  server.saved = [message({}), question, message({ id: "a1", result: "Ab **8** Uhr." })];
  await receive({ result: "Ab **8** Uhr.", is_finished: true });
  await act(async () => channel().connected());
  expect(heard).toEqual([
    "Antwort wird erstellt …",
    "Sucht im Internet",
    "Liest eine Webseite",
    "KI: Ab 8 Uhr.",
  ]);
});

it("tells a screen reader each failure, also the same one again", async () => {
  server.saved = [message({}), question, failed];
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
  server.saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  const loadSaved = server.load;
  const offline = () => Promise.reject(new TypeError("Failed"));
  show();
  const heard = listen();

  server.respond = server.load = offline;
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/nicht erreichbar/);
  // It was written all the same.
  await receive({ result: "Um 8.", is_finished: true });

  ask("Und am Samstag?");
  await screen.findByText("Nicht gesendet");
  const next = message({ id: "q2", message_type: "user", result: "Und am Samstag?" });
  server.saved = [...server.saved, next, message({ id: "a2", result: "...", is_finished: false })];
  server.load = loadSaved;
  await act(async () => channel().connected());
  await receive({ id: "a2", result: "Nie.", is_finished: true });

  server.load = offline;
  ask("Und am Sonntag?");
  await screen.findByText("Nicht gesendet");
  // This time the answer is complete when the connection is back.
  server.saved = [
    ...server.saved,
    message({ id: "q3", message_type: "user", result: "Und am Sonntag?" }),
    message({ id: "a3", result: "Auch nicht." }),
  ];
  server.load = loadSaved;
  await act(async () => channel().connected());
  expect(screen.queryByText("Nicht gesendet")).toBeNull();
  // The text of a call has been heard.
  server.saved = [...server.saved, message({ id: "c1", result: "Guten Tag.", voice_session_id: "7" })];
  await act(async () => channel().connected());
  expect(heard).toEqual([
    "Antwort wird erstellt …",
    "KI: Um 8.",
    "Antwort wird erstellt …",
    "Antwort wird erstellt …",
    "KI: Nie.",
    "Antwort wird erstellt …",
    "KI: Auch nicht.",
  ]);
});

it("does not read the last answer out again when a question is refused", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const last = message({ id: "a1", result: "Ab 8 Uhr." });
  server.saved = [message({}), question, last];
  show();
  const heard = listen();
  server.respond = () => status(404);
  ask("Und am Samstag?");
  await screen.findByText(/konnte nicht gesendet werden/);
  fireEvent.click(button("Antwort neu erzeugen"));
  await screen.findByText(/konnte keine neue Antwort erzeugt werden/);
  expect(heard).toEqual(["Antwort wird erstellt …", "Antwort wird erstellt …"]);
});

it("lets a step that is done run again", async () => {
  server.saved = [message({}), question, unwritten];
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
  server.load = () => new Promise(() => {});
  show();
  await askAndWait();
  await replay(step("s1", "running", "Sucht im Internet"));
  expect(steps()).toEqual(["Sucht im Internet: läuft"]);
});

it("starts without steps when the answer is created again, and keeps them if that fails", async () => {
  server.saved = [message({}), question, unwritten];
  show();
  await replay(step("s1", "done", "Denkt nach"), answered);
  server.saved = [message({}), question, answered];
  vi.spyOn(console, "error").mockImplementation(() => {});
  server.respond = () => status(402);
  fireEvent.click(button("Antwort neu erzeugen"));
  expect(summary()).toBeNull();
  await screen.findByText(/keine weiteren Fragen/);
  expect(summary()).toBeTruthy();

  server.respond = () => Response.json({ status: "ok" });
  fireEvent.click(button("Antwort neu erzeugen"));
  await replay(step("s2", "running", "Sucht im Internet"));
  expect(steps()).toEqual(["Sucht im Internet: läuft"]);
});
