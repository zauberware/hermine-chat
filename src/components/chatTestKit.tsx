import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { IAgent, IConversation, IMessage } from "../api";
import { adoptSettings, type ISettings } from "../settings";
import {
  subscribeChannel,
  type AnswerEvent,
} from "../utils/channels/conversation_channel";
import { Chat } from "./Chat";

// For the tests of the chat. Each file with tests has to mock the channel itself.

export const message = (fields: Partial<IMessage>): IMessage => ({
  id: "welcome",
  message_type: "ai",
  result: "Willkommen im **Rathaus**.",
  is_finished: true,
  has_errors: false,
  ...fields,
});
export const question = message({
  id: "q1",
  message_type: "user",
  result: "Wann ist offen?",
});
export const unwritten = message({ id: "a1", result: "...", is_finished: false });

type Reply = Response | Promise<Response>;
/** The server. Each test starts with the replies that are set below. */
export const server = {} as {
  saved: IMessage[];
  /** To a request for the conversation. */
  load: () => Reply;
  /** To any other request. */
  respond: (path: string) => Reply;
};
export const fetchMock = vi.fn(async (url: string, _init: RequestInit) => {
  const path = url.replace("https://hermine.example", "");
  return path === "/chat/conversations/1" ? server.load() : server.respond(path);
});
export const requests = (method: string) =>
  fetchMock.mock.calls.filter(([, init]) => init.method === method);

export const show = (
  conversation: Partial<IConversation> = {},
  settings: Partial<ISettings> = {},
  agent: Partial<IAgent> = {},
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
      agent={{
        prompts: ["Wann ist offen?", "", null],
        privacyDisclaimer: "Hinweis",
        ...agent,
      }}
      conversation={{
        conversationId: "1",
        messages: server.saved,
        ...conversation,
      }}
      isAccepted={() => true}
      starting={false}
      onStarted={() => {}}
      onSend={() => {}}
      takeAlong={{ current: "" }}
      onStartNew={() => {}}
      title="Bürgerservice"
      calling={calling}
      escape={{ current: undefined }}
      atStake={{ current: { chat: false, call: false } }}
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

export const status = (code: number) => new Response(null, { status: code });
/** What is on the screen. A screen reader hears the same from a line next to it. */
export const log = () => within(screen.getByRole("log"));
export const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");
export const button = (name: string) => screen.getByRole("button", { name });
export const ask = (text = "Wann ist offen?") => {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.keyDown(field(), { key: "Enter" });
};
export const channel = () => vi.mocked(subscribeChannel).mock.lastCall![2];
export const receive = (event: Partial<AnswerEvent>) =>
  act(async () =>
    channel().received({
      id: "a1",
      result: "...",
      is_finished: false,
      ...event,
    }),
  );
export const askAndWait = async () => {
  ask();
  await vi.waitFor(() => expect(requests("POST")).toHaveLength(1));
  await act(async () => {});
};

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("hermine_conversation_tokens", '{"1":"token"}');
  server.saved = [message({})];
  server.load = () => Response.json({ messages: server.saved });
  server.respond = (path) => {
    if (path === "/conversations/1/messages") {
      server.saved = [message({}), question, unwritten];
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
