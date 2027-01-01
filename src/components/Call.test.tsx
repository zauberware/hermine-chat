import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { IMessage } from "../api";
import { adoptSettings } from "../settings";
import { subscribeChannel } from "../utils/channels/conversation_channel";
import { captureMessage } from "../utils/errorReporting";
import { Widget } from "./Widget";

// Nothing leaves the test.
vi.mock("../utils/channels/conversation_channel", () => ({
  subscribeChannel: vi.fn(() => () => {}),
}));
// What reaches Sentry.
vi.mock("../utils/errorReporting", async (original) => ({
  ...(await original<typeof import("../utils/errorReporting")>()),
  captureMessage: vi.fn(),
}));

const HERMINE = "https://hermine.example";
const NOTICE = "Es antwortet eine KI.";
const CONSENT = "hermine_chat_consent:account/agent";
const CALL = "/conversations/1/voice_session";
const ICE_SERVERS = [{ urls: "turn:turn.hermine.example" }];
const message = (fields: Partial<IMessage>) => ({
  message_type: "ai",
  is_finished: true,
  has_errors: false,
  ...fields,
});
const spoken = [
  message({ id: "c", message_type: "voice_call", result: "Voice call", voice_session_id: "7" }),
  message({ id: "q", message_type: "user", result: "Wann ist offen?", voice_session_id: "7" }),
  message({ id: "a", result: "Um acht Uhr.", voice_session_id: "7" }),
];

let voice: Record<string, boolean>;
let messages: unknown[];
/** What the server answers, by the end of the path. */
let answers: Record<string, () => Response | Promise<Response>>;
const fetchMock = vi.fn(async (url: string, _init: RequestInit) => {
  const path = url.replace(HERMINE, "").split("?")[0];
  if (path.endsWith("/new")) {
    return Response.json({ conversation_id: "1", ownership_token: "token" });
  }
  if (path === "/chat/agent") {
    return Response.json({
      prompts: ["Wie geht das?"],
      agentName: "Bürgerservice",
      privacyDisclaimer: NOTICE,
    });
  }
  if (path === "/chat/conversations/1") return Response.json({ messages, voice });
  return answers[path]();
});
const calls = (path: string) =>
  fetchMock.mock.calls.filter(([url]) => url.replace(HERMINE, "").startsWith(path));

/** The end of the line in the browser. The test plays the other one. */
class Peer {
  static last: Peer;
  /** Whether a new one knows its ways through the network at once. */
  static gathering = "complete";
  iceGatheringState = Peer.gathering;
  connectionState = "new";
  localDescription?: { sdp: string };
  addTrack = vi.fn();
  setLocalDescription = vi.fn(async () => {
    this.localDescription = { sdp: "offer" };
  });
  setRemoteDescription = vi.fn(async () => {});
  close = vi.fn();
  onconnectionstatechange?: () => void;
  onicegatheringstatechange?: () => void;
  ontrack?: (event: unknown) => void;
  ondatachannel?: (event: unknown) => void;
  channel = {
    readyState: "open",
    send: vi.fn(),
    onmessage: undefined as ((event: { data: string }) => void) | undefined,
    onclose: undefined as (() => void) | undefined,
  };
  constructor(readonly configuration: RTCConfiguration) {
    Peer.last = this;
  }
  createDataChannel = () => this.channel;
  becomes = (state: string) =>
    act(async () => {
      this.connectionState = state;
      this.onconnectionstatechange?.();
    });
  says = (event: object) =>
    act(async () => this.channel.onmessage?.({ data: JSON.stringify(event) }));
}

/** What plays the sound of the assistant. */
class Loudspeaker {
  static last: Loudspeaker;
  srcObject: { tracks: unknown[] } | null = null;
  play = vi.fn(async (): Promise<void> => {});
  constructor() {
    Loudspeaker.last = this;
  }
}

let track: {
  stop: ReturnType<typeof vi.fn>;
  enabled: boolean;
  onended?: () => void;
};
let getUserMedia: ReturnType<typeof vi.fn>;

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) =>
  act(async () => {
    fireEvent.click(button(name));
  });
const open = async () => {
  render(
    <Widget
      settings={
        adoptSettings({ accountId: "account", agentSlug: "agent", target: HERMINE })
          .settings
      }
    />,
  );
  await click("Chat");
  await screen.findByRole("dialog", { name: "Bürgerservice" });
};
const dial = async () => {
  await open();
  await click("Anrufen");
  await click("Anruf starten");
};
const seconds = (count: number) =>
  act(() => vi.advanceTimersByTimeAsync(count * 1000));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(CONSENT, JSON.stringify({ at: Date.now(), notice: NOTICE }));
  voice = { call: true, dictation: false, readAloud: false };
  messages = [message({ id: "welcome", result: "Willkommen." })];
  answers = {
    [CALL]: () => Response.json({ id: "7", ice_servers: ICE_SERVERS }),
    [`${CALL}/7/connect`]: () => Response.json({ sdp: "answer", type: "answer" }),
  };
  Peer.gathering = "complete";
  track = { stop: vi.fn(), enabled: true };
  getUserMedia = vi.fn(async () => ({
    getTracks: () => [track],
    getAudioTracks: () => [track],
  }));
  vi.stubGlobal("navigator", { language: "de-DE", mediaDevices: { getUserMedia } });
  vi.stubGlobal("RTCPeerConnection", Peer);
  vi.stubGlobal("MediaStream", class {
    constructor(readonly tracks: unknown[]) {}
  });
  vi.stubGlobal("Audio", Loudspeaker);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const noButton = () =>
  expect(screen.queryByRole("button", { name: "Anrufen" })).toBeNull();

it("offers no call if the agent does not allow it, before the consent, or where the browser cannot call", async () => {
  voice.call = false;
  await open();
  noButton();
  cleanup();

  voice.call = true;
  localStorage.removeItem(CONSENT);
  await open();
  noButton();
  await click("Akzeptieren und loslegen");
  expect(await screen.findByRole("button", { name: "Anrufen" })).toBeTruthy();
  cleanup();

  vi.stubGlobal("RTCPeerConnection", undefined);
  await open();
  noButton();
});

it("calls the assistant, mutes, hangs up and shows what was said", async () => {
  await open();
  await click("Anrufen");
  // Not before the visitor has read what happens and wants it.
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(calls(CALL)).toHaveLength(0);
  await click("Anruf starten");

  const [[, { method, headers }], [connect, { body }]] = calls(CALL);
  expect(method).toBe("POST");
  expect((headers as Headers).get("X-Conversation-Token")).toBe("token");
  // The assistant speaks the language of the widget.
  expect(connect).toBe(`${HERMINE}${CALL}/7/connect`);
  expect(JSON.parse(String(body)).sdp).toBe("offer");
  const peer = Peer.last;
  expect(peer.configuration.iceServers).toEqual(ICE_SERVERS);
  expect(peer.setRemoteDescription).toHaveBeenCalledWith({ type: "answer", sdp: "answer" });
  expect(screen.getByText("Verbindung wird aufgebaut …")).toBeTruthy();
  // It has its place already, or it would come up under a finger that is about to hang up.
  await click("Stummschalten");
  expect(track.enabled).toBe(true);

  const sound = {};
  peer.ontrack!({ track: sound });
  expect(Loudspeaker.last.srcObject?.tracks).toEqual([sound]);
  expect(Loudspeaker.last.play).toHaveBeenCalled();
  await peer.becomes("connected");
  expect(screen.getByText("Ich höre zu …")).toBeTruthy();
  await peer.says({ type: "state", state: "speaking" });
  expect(screen.getByText("Die KI spricht …")).toBeTruthy();
  await peer.says({ type: "state", state: "thinking" });
  expect(screen.getByText("Einen Moment bitte …")).toBeTruthy();
  await peer.says({ type: "state", state: "idle" });

  await click("Stummschalten");
  expect(track.enabled).toBe(false);
  expect(screen.getByText("Ihr Mikrofon ist stummgeschaltet.")).toBeTruthy();
  await click("Mikrofon einschalten");
  expect(track.enabled).toBe(true);

  messages = [...messages, spoken[0]];
  await click("Auflegen");
  // They would jump away when the text arrives.
  expect(await screen.findByText("Sprachanruf")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Wie geht das?" })).toBeNull();
  messages = [...messages, ...spoken.slice(1)];
  expect(track.stop).toHaveBeenCalled();
  expect(peer.channel.send).toHaveBeenCalledWith('{"type":"bye"}');
  expect(peer.close).toHaveBeenCalled();
  expect(Loudspeaker.last.srcObject).toBeNull();
  expect(await screen.findByText("Um acht Uhr.", {}, { timeout: 3000 })).toBeTruthy();
  expect(screen.getByText("Sprachanruf")).toBeTruthy();
  // The server has no request for it that it could repeat.
  expect(screen.queryByRole("button", { name: "Antwort neu erzeugen" })).toBeNull();

  await click("Anrufen");
  await click("Anruf starten");
  await Peer.last.becomes("connected");
  messages = [...messages, message({ id: "a2", result: "Bis bald.", voice_session_id: "8" })];
  await click("Auflegen");
  expect(await screen.findByText("Bis bald.")).toBeTruthy();
});

it("says that a new conversation ends the call, and hangs up before the chat is deleted", async () => {
  await open();
  await click("Anrufen");
  // Without a call there is nothing to lose yet.
  await click("Neue Unterhaltung");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await click("Anrufen");
  await click("Anruf starten");
  await Peer.last.becomes("connected");

  await click("Neue Unterhaltung");
  const question = screen.getByRole("alertdialog");
  expect(question.textContent).toContain("laufender Sprachanruf wird dabei beendet");
  await click("Abbrechen");
  expect(track.stop).not.toHaveBeenCalled();

  await click("Neue Unterhaltung");
  let hungUp: boolean | undefined;
  let askedAgain = false;
  const answer = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init) => {
    if (init?.method === "DELETE") {
      hungUp = Peer.last.close.mock.calls.length > 0;
      return Response.json({ status: "deleted" });
    }
    if (url.endsWith("/new")) return Response.json({ conversation_id: "2" });
    if (url.endsWith("/chat/conversations/2")) return Response.json({ messages, voice });
    askedAgain ||= hungUp !== undefined;
    return answer(url, init);
  });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await click("Löschen und neu beginnen");
  expect(hungUp).toBe(true);
  expect(track.stop).toHaveBeenCalled();
  expect(await screen.findByText("Ihr Chat wurde endgültig gelöscht.")).toBeTruthy();
  // Not even for the last words of the call.
  await seconds(5);
  expect(askedAgain).toBe(false);
});

it("hangs up before the chat is deleted from the menu, and says so", async () => {
  await dial();
  await Peer.last.becomes("connected");
  await click("Datenschutz");
  await click("Chat endgültig löschen");
  expect(screen.getByRole("alertdialog").textContent).toContain("Sprachanruf");
  let hungUp: boolean | undefined;
  const answer = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (url, init) => {
    if (init?.method !== "DELETE") return answer(url, init);
    hungUp = Peer.last.close.mock.calls.length > 0;
    return Response.json({ status: "deleted" });
  });
  await click("Endgültig löschen");
  expect(hungUp).toBe(true);
});

it("ends the call when another tab withdraws the consent, and goes on with the messages", async () => {
  await dial();
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: CONSENT, newValue: null }));
  });
  expect(track.stop).toHaveBeenCalled();
  await click("Akzeptieren und loslegen");
  expect(screen.getByRole("textbox")).toBeTruthy();
});

it.each([
  ["no line is free", CALL + "/7/connect", 503, /keine Leitung frei/],
  ["the line cannot be set up", CALL + "/7/connect", 502, /nicht aufgebaut werden/],
  ["the budget is used up", CALL, 402, /Anrufe sind zurzeit nicht möglich/],
  ["the agent does not allow it any more", CALL, 404, /Anrufe sind zurzeit nicht möglich/],
  ["too many call", CALL, 429, /zu viele Anfragen/],
])("says so when %s, and lets go of the microphone", async (_, path, status, hint) => {
  answers[path] = () => Response.json({ error: "Worker: 10.0.0.1" }, { status });
  await dial();
  expect(screen.getByText(hint)).toBeTruthy();
  expect(screen.queryByText(/10\.0\.0\.1/)).toBeNull();
  expect(track.stop).toHaveBeenCalled();
  await click("Zurück zum Chat");
  expect(screen.getByRole("textbox")).toBeTruthy();
});

it("costs no line when the microphone is refused, and lets the visitor try again", async () => {
  getUserMedia.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
  await dial();
  expect(screen.getByText(/nicht freigegeben/)).toBeTruthy();
  expect(calls(CALL)).toHaveLength(0);
  await click("Anruf starten");
  expect(calls(CALL)).toHaveLength(2);
});

it.each([
  [{ type: "session_end", reason: "idle" }, /länger nichts zu hören/],
  [{ type: "session_end", reason: "max_duration" }, /längste Dauer/],
  [{ type: "session_end", reason: "cost_cap" }, /längste Dauer/],
  [{ type: "session_end", reason: "new" }, /^Das Gespräch ist beendet\.$/],
])("says why the server has ended the call: %o", async (event, hint) => {
  await dial();
  await Peer.last.becomes("connected");
  await Peer.last.says(event);
  expect(screen.getByText(hint)).toBeTruthy();
  expect(track.stop).toHaveBeenCalled();
  expect(button("Anruf starten")).toBeTruthy();
});

it("waits for a connection that comes back, and says so when it does not", async () => {
  await dial();
  const peer = Peer.last;
  await peer.becomes("connected");
  await peer.says({ type: "state", state: "speaking" });
  button("Stummschalten").focus();
  await peer.becomes("disconnected");
  expect(screen.getByText(/Verbindung ist unterbrochen/)).toBeTruthy();
  expect(track.stop).not.toHaveBeenCalled();
  // Whoever uses the keyboard must not end up in the page.
  expect(document.activeElement).toBe(button("Stummschalten"));
  await peer.becomes("connected");
  expect(screen.getByText("Die KI spricht …")).toBeTruthy();
  await peer.becomes("failed");
  expect(screen.getByText(/Verbindung ist abgebrochen/)).toBeTruthy();
  expect(track.stop).toHaveBeenCalled();
});

it("ignores what it does not understand, and a line that the server has replaced", async () => {
  await dial();
  const peer = Peer.last;
  await peer.becomes("connected");
  for (const data of ["ping", "null", "1"]) {
    expect(() => peer.channel.onmessage!({ data })).not.toThrow();
  }
  const own = { ...peer.channel };
  peer.ondatachannel!({ channel: own });
  await act(async () => peer.channel.onclose!());
  expect(button("Auflegen")).toBeTruthy();
  await act(async () => own.onclose!());
  expect(screen.getByText(/Verbindung ist abgebrochen/)).toBeTruthy();
});

it("sends an offer that names all ways to the browser", async () => {
  Peer.gathering = "gathering";
  await dial();
  expect(calls(`${CALL}/7/connect`)).toHaveLength(0);
  const peer = Peer.last;
  peer.localDescription = { sdp: "offer with all ways" };
  peer.iceGatheringState = "complete";
  await act(async () => peer.onicegatheringstatechange!());
  const [[, { body }]] = calls(`${CALL}/7/connect`);
  expect(JSON.parse(String(body)).sdp).toBe("offer with all ways");
});

it("does not wait long for a way that nobody finds", async () => {
  Peer.gathering = "gathering";
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await dial();
  await seconds(3);
  expect(calls(`${CALL}/7/connect`)).toHaveLength(1);
});

it("ends a call that the visitor cannot hear", async () => {
  await dial();
  Loudspeaker.last.play.mockRejectedValue(new DOMException("", "NotAllowedError"));
  await act(async () => Peer.last.ontrack!({ track: {} }));
  expect(screen.getByText(/nicht aufgebaut werden/)).toBeTruthy();
  expect(Peer.last.close).toHaveBeenCalled();
});

it("keeps the focus in the chat when the call is over", async () => {
  await dial();
  await Peer.last.becomes("connected");
  button("Auflegen").focus();
  await Peer.last.says({ type: "session_end", reason: "idle" });
  expect(document.activeElement).toBe(screen.getByRole("group", { name: "Sprachanruf" }));

  await click("Anruf starten");
  await Peer.last.becomes("connected");
  button("Auflegen").focus();
  await click("Auflegen");
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
});

it("does not end a call that is on when the time to connect is over", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await dial();
  await Peer.last.becomes("connected");
  await seconds(46);
  expect(button("Auflegen")).toBeTruthy();
  expect(track.stop).not.toHaveBeenCalled();
});

it("ends the call when the chat crashes", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await dial();
  await Peer.last.becomes("connected");
  messages = [null];
  await act(async () => vi.mocked(subscribeChannel).mock.lastCall![2].connected());
  expect(screen.getByText(/Im Chat ist ein Fehler aufgetreten/)).toBeTruthy();
  expect(track.stop).toHaveBeenCalled();
  expect(Peer.last.close).toHaveBeenCalled();
});

it("ends the call when the microphone is gone", async () => {
  await dial();
  await Peer.last.becomes("connected");
  await act(async () => track.onended!());
  expect(screen.getByText(/Mikrofon ist nicht mehr verfügbar/)).toBeTruthy();
  expect(Peer.last.close).toHaveBeenCalled();
});

it("takes no line when the microphone is gone before the server answers", async () => {
  let answer = (_: Response) => {};
  answers[CALL] = () => new Promise((resolve) => (answer = resolve));
  await dial();
  await act(async () => track.onended?.());
  await act(async () => answer(Response.json({ id: "7", ice_servers: [] })));
  expect(screen.getByText(/Mikrofon ist nicht mehr verfügbar/)).toBeTruthy();
  expect(calls(`${CALL}/7/connect`)).toHaveLength(0);
});

it.each([
  ["the microphone is lost", "microphone lost", () => track.onended!()],
  ["the line is closed", "connection lost", () => Peer.last.channel.onclose!()],
  ["the connection is lost", "connection lost", () => Peer.last.becomes("failed")],
])("reports once when %s", async (_, text, happens) => {
  await dial();
  await Peer.last.becomes("connected");
  await act(async () => happens());
  await act(async () => Peer.last.channel.onclose!());
  expect(vi.mocked(captureMessage).mock.calls).toEqual([[`Voice call: ${text}`]]);
});

it("reports a call that does not come about", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await dial();
  await Peer.last.becomes("failed");
  await click("Anruf starten");
  await seconds(46);
  answers[`${CALL}/7/connect`] = () => new Response(null, { status: 502 });
  await click("Anruf starten");
  expect(vi.mocked(captureMessage).mock.calls).toEqual([
    ["Voice call: connection failed"],
    ["Voice call: no connection in time"],
    ["Voice call: could not be set up"],
  ]);
});

it("reports nothing that people or limits decide", async () => {
  getUserMedia.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
  await dial();
  for (const status of [402, 404, 429, 503]) {
    answers[CALL] = () => new Response(null, { status });
    await click("Anruf starten");
  }
  answers[CALL] = () => Response.json({ id: "7", ice_servers: [] });
  await click("Anruf starten");
  await Peer.last.becomes("connected");
  await click("Auflegen");
  await act(async () => {
    Peer.last.channel.onclose!();
    track.onended!();
  });
  expect(captureMessage).not.toHaveBeenCalled();
});

it("does not speak of a lost connection when there never was one", async () => {
  await dial();
  await Peer.last.becomes("failed");
  expect(screen.getByText(/nicht aufgebaut werden/)).toBeTruthy();
});

it("does not call before the answer that is being written is complete", async () => {
  const question = message({ id: "q1", message_type: "user", result: "Hallo?" });
  messages = [question, message({ id: "a1", result: "Ei", is_finished: false })];
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await dial();
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(screen.getByText("Die KI schreibt noch eine Antwort. Danach können Sie anrufen.")).toBeTruthy();
  messages = [question, message({ id: "a1", result: "Ein Moment." })];
  await seconds(11);
  await click("Anruf starten");
  expect(getUserMedia).toHaveBeenCalled();
});

it("gives up when nobody answers", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await dial();
  await seconds(46);
  expect(screen.getByText(/nicht aufgebaut werden/)).toBeTruthy();
  expect(track.stop).toHaveBeenCalled();
});

it("hangs up when the chat is closed, but not with Escape", async () => {
  await dial();
  await Peer.last.becomes("connected");
  for (const name of ["Auflegen", "Neue Unterhaltung"]) {
    fireEvent.keyDown(button(name), { key: "Escape" });
  }
  expect(track.stop).not.toHaveBeenCalled();
  await click("Chat schließen");
  expect(track.stop).toHaveBeenCalled();
  await click("Chat");
  // Not the call that is over.
  expect(screen.getByRole("textbox")).toBeTruthy();
  // The server gets the last words when the visitor is back already.
  messages = [...messages, ...spoken];
  expect(await screen.findByText("Um acht Uhr.", {}, { timeout: 3000 })).toBeTruthy();
});

it.each([
  "Anruf starten",
  "Neue Unterhaltung",
])("goes back to the chat with Escape on %s while there is no call", async (name) => {
  await open();
  await click("Anrufen");
  fireEvent.keyDown(button(name), { key: "Escape" });
  expect(screen.getByRole("textbox")).toBeTruthy();
});

it("does not keep the microphone when the chat is closed before the visitor allows it", async () => {
  let allow = (_: unknown) => {};
  getUserMedia.mockReturnValue(new Promise((resolve) => (allow = resolve)));
  await dial();
  expect(screen.getByText(/Bitte erlauben Sie/)).toBeTruthy();
  await click("Chat schließen");
  await act(async () => allow({ getTracks: () => [track] }));
  expect(track.stop).toHaveBeenCalled();
  expect(calls(CALL)).toHaveLength(0);
});
