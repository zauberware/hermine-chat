import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createFetchConfig } from "../utils";
import { subscribeChannel } from "../utils/channels/conversation_channel";
import { startErrorReporting } from "../utils/errorReporting";
import {
  createConversation,
  deleteConversationRemote,
  exportConversation,
  getConversation,
  sendMessage,
  submitMessageFeedback,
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
  const fetchMock = vi.fn(async (..._args: any[]) => answer(500));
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

it.each([200, 500])(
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
    await submitMessageFeedback(
      CONVERSATION_ID,
      CONVERSATION_ID,
      MESSAGE,
      "agent",
      "account",
      TARGET,
    ).catch(() => {});
    await exportConversation(CONVERSATION_ID, TARGET, config);
    await deleteConversationRemote(CONVERSATION_ID, TARGET, config);

    const output = JSON.stringify(written.map(({ mock }) => mock.calls));
    expect(output).not.toContain(CONVERSATION_ID);
    expect(output).not.toContain(MESSAGE);
  },
);

it("hands on what the server sends without writing it to the console", () => {
  const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
  const received = vi.fn();
  vi.stubGlobal(
    "WebSocket",
    class {
      close() {}
    },
  );
  const subscription = subscribeChannel(CONVERSATION_ID, TARGET, received);

  subscription.received({ result: MESSAGE });

  expect(received).toHaveBeenCalledWith({ result: MESSAGE });
  expect(debug).not.toHaveBeenCalled();
});
