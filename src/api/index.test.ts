import { adapters } from "@rails/actioncable";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { adoptSettings } from "../settings";
import { createFetchConfig } from "../utils";
import { subscribeChannel } from "../utils/channels/conversation_channel";
import { startErrorReporting } from "../utils/errorReporting";
import {
  createConversation,
  deleteConversationRemote,
  exportConversation,
  loadAgent,
  loadOrCreateConversation,
  sendMessage,
  sendFeedback,
} from "./index";

const CONVERSATION_ID = "a585678e-0000-4000-8000-fdca6a1c91c9";
const MESSAGE = "message of the visitor";
const TARGET = "https://hermine.example";
const agent = (agentSlug: string, accountId = "account") =>
  adoptSettings({ accountId, agentSlug, target: TARGET }).settings;
const AGENT = agent("agent");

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

  localStorage.setItem("hermine_conversation_ids", JSON.stringify([CONVERSATION_ID]));
  await loadOrCreateConversation(AGENT, [], () => true);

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
    const load = () => loadOrCreateConversation(AGENT, [], () => true);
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

    await createConversation(AGENT);
    await loadOrCreateConversation(AGENT, [], () => true);
    await sendMessage(MESSAGE, CONVERSATION_ID, TARGET, config);
    await sendFeedback(CONVERSATION_ID, CONVERSATION_ID, TARGET, config, {
      sentiment: "positive",
      comment: MESSAGE,
    }).catch(() => {});
    await exportConversation(CONVERSATION_ID, AGENT);
    await deleteConversationRemote(CONVERSATION_ID, AGENT);

    const output = JSON.stringify(written.map(({ mock }) => mock.calls));
    expect(output).not.toContain(CONVERSATION_ID);
    expect(output).not.toContain(MESSAGE);
  },
);

it("tells the server the language of the widget, not as a parameter that it would save", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => answer(200, { privacyDisclaimer: "" }));
  vi.stubGlobal("fetch", fetch);
  await loadAgent(AGENT);
  const [url, { headers }] = fetch.mock.calls[0];
  expect(url).toBe(`${TARGET}/chat/agent`);
  expect((headers as Headers).get("Accept-Language")).toBe("en");
});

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

/** Stands in for hermine.ai, which has these conversations: ids and the slugs of their agents. */
const hermineWith = (conversations: Record<string, string>) => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string, { method, headers }: RequestInit) => {
    const path = url.replace(TARGET, "");
    const slug = new Headers(headers).get("X-Agent-Slug")!;
    const token = new Headers(headers).get("X-Conversation-Token");
    requests.push(`${method} ${path} ${token}`);
    if (path.endsWith("/new")) {
      const id = `new-${slug}-${requests.length}`;
      conversations[id] = slug;
      return answer(201, { conversation_id: id, ownership_token: `token of ${id}` });
    }
    const id = path.split("/").at(-1)!;
    if (conversations[id] !== slug || token !== `token of ${id}`) return answer(404);
    if (method === "DELETE") delete conversations[id];
    return answer(200, { messages: [] });
  });
  return requests;
};
const load = async (settings = AGENT, left: string[] = [], isAccepted = () => true) =>
  (await loadOrCreateConversation(settings, left, isAccepted))?.conversationId;
const storeAsVersion1 = (...ids: string[]) => {
  localStorage.setItem("hermine_conversation_ids", JSON.stringify(ids));
  localStorage.setItem(
    "hermine_conversation_tokens",
    JSON.stringify(Object.fromEntries(ids.map((id) => [id, `token of ${id}`]))),
  );
};

it("keeps the conversations with two agents of a website apart", async () => {
  hermineWith({});
  const a = await load(agent("a"));
  const b = await load(agent("b"));
  // The same slug in another account is another agent.
  const other = await load(agent("a", "other"));
  expect(new Set([a, b, other]).size).toBe(3);

  expect(await load(agent("a"))).toBe(a);
  expect(await load(agent("b"))).toBe(b);
  const next = await load(agent("b"), [b!]);
  expect(next).not.toBe(b);
  expect(await load(agent("b"))).toBe(next);
  expect(await load(agent("a"))).toBe(a);
  expect(await deleteConversationRemote(a!, agent("a"))).toBe("deleted");
});

it("goes on with a conversation of version 1, also after another agent did not find it", async () => {
  const requests = hermineWith({ "from-1": "a" });
  storeAsVersion1("from-1");
  const b = await load(agent("b"));
  expect(requests).toContain("GET /chat/conversations/from-1 token of from-1");
  expect(b).not.toBe("from-1");
  expect(localStorage.getItem("hermine_conversation_tokens")).toContain("token of from-1");

  expect(await load(agent("a"))).toBe("from-1");
  // Asks for it only once.
  requests.length = 0;
  expect(await load(agent("b"))).toBe(b);
  expect(requests).toEqual([`GET /chat/conversations/${b} token of ${b}`]);
});

it("finds the conversation of version 1 also behind one with another agent", async () => {
  hermineWith({ "from-b": "b", "from-a": "a" });
  storeAsVersion1("from-b", "from-a");
  expect(await load(agent("a"))).toBe("from-a");
});

it("forgets a deleted conversation of version 1 everywhere, and no other one", async () => {
  hermineWith({ "from-a": "a", "from-b": "b" });
  storeAsVersion1("from-a", "from-b");
  await load(agent("a"));
  expect(await deleteConversationRemote("from-a", agent("a"))).toBe("deleted");
  expect(JSON.stringify(localStorage)).not.toContain("from-a");
  expect(await load(agent("b"))).toBe("from-b");
});

it("keeps the conversation another tab has started when the last one is deleted here", async () => {
  hermineWith({});
  const last = await load();
  const next = await load(AGENT, [last!]);
  expect(await deleteConversationRemote(last!, AGENT)).toBe("deleted");
  expect(await load()).toBe(next);
});

it("keeps the token of a conversation that the server does not find for a deletion", async () => {
  hermineWith({ "from-1": "a" });
  storeAsVersion1("from-1");
  const b = await load(agent("b"));
  hermineWith({});
  const stored = { ...localStorage };
  expect(await deleteConversationRemote("from-1", agent("b"))).toBe("gone");
  expect(await deleteConversationRemote(b!, agent("b"))).toBe("gone");
  expect({ ...localStorage }).toEqual(stored);
});

/** Another tab stores a conversation while this one is loading. */
const storesDuringRequest = (id: string) => {
  const hermine = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const response = await hermine(url, init);
    vi.stubGlobal("fetch", hermine);
    localStorage.setItem(OWN, JSON.stringify({ id, token: `token of ${id}` }));
    return response;
  });
};
const OWN = "hermine_chat_conversation:account/agent";
const storedId = () => JSON.parse(localStorage.getItem(OWN)!).id;

it.each([
  ["of its own", () => localStorage.setItem(OWN, '{"id":"7","token":"token of 7"}')],
  ["of version 1", () => storeAsVersion1("7")],
])("does not replace what another tab has stored while it loads one %s", async (_, store) => {
  hermineWith({ 7: "agent", 8: "agent" });
  store();
  storesDuringRequest("8");
  expect(await load()).toBe("7");
  expect(storedId()).toBe("8");
});

it("goes on with what another tab has started, instead of creating one more", async () => {
  const requests = hermineWith({ 8: "agent" });
  localStorage.setItem(OWN, '{"id":"7","token":"token of 7"}');
  storesDuringRequest("8");
  expect(await load()).toBe("8");
  // The same for a visitor who wants to leave 7.
  expect(await load(AGENT, ["7"])).toBe("8");
  expect(requests.filter((request) => request.includes("/new"))).toEqual([]);
});

it.each([
  ["the last one turns out to be gone", ["7"], "/chat/conversations/7"],
  ["one of version 1 turns out to be gone", ["7", "8"], "/chat/conversations/7"],
  ["there is a new one", [], "/new"],
])("asks for nothing more if the consent is over when %s", async (_, ids, path) => {
  storeAsVersion1(...ids);
  const requests = hermineWith({ 8: "agent" });
  expect(await load(AGENT, [], () => requests.length === 0)).toBeUndefined();
  expect(requests).toEqual([expect.stringContaining(path)]);
});

it.each([[{}], [{ privacyDisclaimer: null }], [null]])(
  "takes an agent without a notice for a fault, not for one that needs no consent: %j",
  async (body) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => answer(200, body));
    expect(await loadAgent(AGENT)).toBeUndefined();
    vi.stubGlobal("fetch", async () => answer(200, { privacyDisclaimer: "" }));
    expect(await loadAgent(AGENT)).toEqual({ privacyDisclaimer: "" });
  },
);
