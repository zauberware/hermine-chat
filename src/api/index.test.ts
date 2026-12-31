import { adapters } from "@rails/actioncable";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFetchConfig } from "../utils";
import { subscribeChannel } from "../utils/channels/conversation_channel";
import { startErrorReporting } from "../utils/errorReporting";
import {
  createConversation,
  deleteConversationRemote,
  exportConversation,
  getConversation,
  loadOrCreateConversation,
  sendMessage,
  sendFeedback,
} from "./index";

const CONVERSATION_ID = "a585678e-0000-4000-8000-fdca6a1c91c9";
const MESSAGE = "message of the visitor";
const TARGET = "https://hermine.example";

const answer = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });

const sent = (fetchMock: ReturnType<typeof vi.fn>, address: string) =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).includes(address))
    .map(([, request]) => String(request.body));

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reports a conversation that could not be loaded without its id", async () => {
  const fetchMock = vi.fn(async (..._args: any[]) => answer(404));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.spyOn(console, "error").mockImplementation(() => {});
  startErrorReporting();

  await getConversation(CONVERSATION_ID, TARGET, createFetchConfig("b", "a"));

  expect(sent(fetchMock, CONVERSATION_ID)).toHaveLength(1);
  await vi.waitFor(() =>
    expect(sent(fetchMock, "sentry.zauberware.com")).toHaveLength(1),
  );
  const [report] = sent(fetchMock, "sentry.zauberware.com");
  expect(report).toContain("Could not load or recreate conversation");
  expect(report).not.toContain(CONVERSATION_ID);
});

it.each([429, 503])(
  "keeps the conversation while the server has a problem, HTTP %i",
  async (status) => {
    localStorage.setItem(
      "hermine_conversation_ids",
      JSON.stringify([CONVERSATION_ID]),
    );
    const fetchMock = vi.fn(async (..._args: any[]) => answer(status));
    vi.stubGlobal("fetch", fetchMock);
    const load = () =>
      loadOrCreateConversation("account", "agent", TARGET, false);
    await expect(load()).rejects.toThrow();

    fetchMock.mockImplementation(async () => answer(200, { messages: [] }));
    expect((await load())?.conversationId).toBe(CONVERSATION_ID);
  },
);

it.each([200, 404])(
  "writes no ids and messages to the console, HTTP %i",
  async (status) => {
    const written = (["debug", "log", "info", "warn", "error"] as const).map(
      (level) => vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const body = {
      conversation_id: CONVERSATION_ID,
      ownership_token: "token",
      messages: [{ id: CONVERSATION_ID, result: MESSAGE }],
    };
    vi.stubGlobal("fetch", async () => answer(status, body));
    // jsdom has neither of them.
    Object.assign(URL, { createObjectURL: () => "#", revokeObjectURL() {} });
    localStorage.setItem(
      "hermine_conversation_tokens",
      JSON.stringify({ [CONVERSATION_ID]: "token" }),
    );
    const config = createFetchConfig("agent", "account");

    await createConversation("account", "agent", TARGET, config);
    await getConversation(CONVERSATION_ID, TARGET, config);
    await sendMessage(MESSAGE, CONVERSATION_ID, TARGET, config);
    await sendFeedback(CONVERSATION_ID, CONVERSATION_ID, TARGET, config, {
      sentiment: "positive",
      comment: MESSAGE,
    }).catch(() => {});
    await exportConversation(CONVERSATION_ID, TARGET, config);
    await deleteConversationRemote(CONVERSATION_ID, TARGET, config);

    const output = JSON.stringify(written.map(({ mock }) => mock.calls));
    expect(output).not.toContain(CONVERSATION_ID);
    expect(output).not.toContain(MESSAGE);
  },
);

it("hands on what the server sends without writing it to the console", () => {
  const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
  let socket: any;
  vi.spyOn(adapters, "WebSocket", "get").mockReturnValue(
    class {
      static OPEN = 1;
      readyState = 0;
      protocol = "actioncable-v1-json";
      sent: string[] = [];
      constructor() {
        socket = this;
      }
      send = (data: string) => this.sent.push(data);
      close = vi.fn();
    } as never,
  );
  const callbacks = { connected: vi.fn(), received: vi.fn(), stepped: vi.fn() };
  const unsubscribe = subscribeChannel(CONVERSATION_ID, TARGET, callbacks);
  const say = (data: unknown) => socket.onmessage({ data: JSON.stringify(data) });

  socket.readyState = 1;
  socket.onopen();
  say({ type: "welcome" });
  const { identifier } = JSON.parse(socket.sent[0]);
  expect(JSON.parse(identifier)).toEqual({
    channel: "ChatbotChannel",
    conversation_id: CONVERSATION_ID,
    step_locale: "en",
  });
  say({ type: "confirm_subscription", identifier });
  say({ identifier, message: { result: MESSAGE } });
  const step = { type: "step", id: "s1", state: "running", label: "Thinking" };
  say({ identifier, message: step });

  expect(callbacks.connected).toHaveBeenCalledOnce();
  expect(callbacks.received.mock.calls).toEqual([[{ result: MESSAGE }]]);
  expect(callbacks.stepped.mock.calls).toEqual([[step]]);
  expect(debug).not.toHaveBeenCalled();
  unsubscribe();
  expect(socket.close).toHaveBeenCalled();

  // Before there is a connection, ActionCable leaves it open.
  subscribeChannel(CONVERSATION_ID, TARGET, callbacks)();
  expect(socket.close).not.toHaveBeenCalled();
  socket.readyState = 1;
  socket.onopen();
  say({ type: "welcome" });
  say({ type: "confirm_subscription", identifier });
  expect(socket.close).toHaveBeenCalled();
  expect(callbacks.connected).toHaveBeenCalledOnce();
});
