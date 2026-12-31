import type { Page, WebSocketRoute } from "@playwright/test";
import { conversation, cors, HERMINE } from "./customerPage";

export const QUESTION = "Wann hat das Rathaus geöffnet?";

/** Stands in for hermine.ai with one conversation, which outlives the page. */
export async function startHermine(page: Page, voice = {}) {
  const messages: Record<string, unknown>[] = [...conversation.messages];
  let asked = () => {};
  const question = new Promise<void>((resolve) => (asked = resolve));
  let cable: WebSocketRoute;
  let identifier: string;
  let listens = () => {};

  /** `result` is the whole text so far. */
  const write = async (
    result: string,
    is_finished = false,
    has_errors = false,
  ) => {
    await question;
    const answer = Object.assign(messages.at(-1)!, {
      result,
      is_finished,
      has_errors,
    });
    cable.send(JSON.stringify({ identifier, message: answer }));
  };
  const step = async (label: string, state = "running") => {
    await question;
    const message = { type: "step", id: label, state, label };
    cable.send(JSON.stringify({ identifier, message }));
  };
  /** Two lines of a call. */
  const say = (question: string, answer: string) =>
    [
      { message_type: "voice_call", result: "Voice call" },
      { message_type: "user", result: question },
      { message_type: "ai", result: answer },
    ].forEach((line, index) =>
      messages.push({ id: `c${index}`, is_finished: true, voice_session_id: "7", ...line }),
    );
  const finish = (result: string) => write(result, true);
  const fail = () => write("Timeout", true, true);

  await page.route(`${HERMINE}/chat/conversations/1`, (route) =>
    route.fulfill({ json: { ...conversation, messages, voice }, headers: cors }),
  );
  await page.route(`${HERMINE}/conversations/1/messages`, (route) => {
    // The question of the browser whether the page may send this.
    if (route.request().method() === "OPTIONS") return route.fallback();
    const { result } = route.request().postDataJSON().message;
    messages.push(
      { id: "q1", message_type: "user", result, is_finished: true },
      { id: "a1", message_type: "ai", result: "...", is_finished: false },
    );
    asked();
    return route.fulfill({ status: 201, json: { id: "q1" }, headers: cors });
  });
  await page.route(`${HERMINE}/chat/conversations/1/stop?locale=*`, async (route) => {
    await finish("Das Rathaus hat\n\n---\n*Abgebrochen*");
    return route.fulfill({ json: { status: "ok" }, headers: cors });
  });
  await page.route(`${HERMINE}/chat/conversations/a1/rerun`, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    Object.assign(messages.at(-1)!, {
      result: "...",
      is_finished: false,
      has_errors: false,
    });
    return route.fulfill({ json: { status: "ok" }, headers: cors });
  });
  await page.routeWebSocket(`${HERMINE.replace("http", "ws")}/cable`, (ws) => {
    cable = ws;
    ws.onMessage((data) => {
      ({ identifier } = JSON.parse(String(data)));
      ws.send(JSON.stringify({ type: "confirm_subscription", identifier }));
      listens();
    });
    ws.send(JSON.stringify({ type: "welcome" }));
  });
  /** What is written before is lost. */
  const listener = () => new Promise<void>((resolve) => (listens = resolve));
  return { write, step, say, finish, fail, listener };
}
