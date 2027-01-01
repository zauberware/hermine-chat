import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { expect, it, vi, type Mock } from "vitest";
import { captureMessage } from "../utils/errorReporting";
import {
  askAndWait,
  button,
  fetchMock,
  field,
  message,
  question,
  requests,
  server,
  show,
  unwritten,
} from "./chatTestKit";

vi.mock("../utils/channels/conversation_channel", () => ({
  subscribeChannel: vi.fn(() => () => {}),
}));
// What reaches Sentry.
vi.mock("../utils/errorReporting", async (original) => ({
  ...(await original<typeof import("../utils/errorReporting")>()),
  captureMessage: vi.fn(),
}));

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
  vi.stubGlobal("navigator", { language: "de-DE" });
  show(dictating);
  expect(screen.queryByRole("button", { name: "Diktieren" })).toBeNull();
});

it("puts dictated text behind what is in the field and sends nothing", async () => {
  vi.useFakeTimers();
  const { track, getUserMedia } = microphone();
  let done = false;
  server.respond = (path) =>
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
  expect(screen.getByText(/Ihre Stimme wird zur Verarbeitung übertragen/)).toBeTruthy();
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
  server.saved = [message({}), question, unwritten];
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

it("lets the visitor go on without the text while the server still works on it", async () => {
  vi.useFakeTimers();
  microphone();
  server.respond = () => Response.json({ status: "processing", job_id: "stt_1" });
  show(dictating);
  fireEvent.change(field(), { target: { value: "Guten Tag" } });
  await click("Diktieren");
  await click("Aufnahme beenden");
  await seconds(2);
  await click("Aufnahme verwerfen");
  expect(screen.queryByText(/in Text umgewandelt/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Aufnahme verwerfen" })).toBeNull();
  // It does not ask for the text any more.
  const { length } = fetchMock.mock.calls;
  await seconds(5);
  expect(fetchMock.mock.calls).toHaveLength(length);
  server.respond = () => Response.json({});
  await click("Senden");
  expect(String(requests("POST").at(-1)![1].body)).toContain("Guten Tag");
});

it("keeps the focus in the chat when the text comes while it is on the way out", async () => {
  vi.useFakeTimers();
  microphone();
  server.respond = () => Response.json({ status: "processing", job_id: "stt_1" });
  show(dictating);
  await click("Diktieren");
  await click("Aufnahme beenden");
  screen.getByRole("button", { name: "Aufnahme verwerfen" }).focus();
  server.respond = () => Response.json({ status: "completed", text: "Hallo" });
  await seconds(5);
  expect(field()).toHaveProperty("value", "Hallo");
  // Not in the field: an Enter that comes too late would send what nobody has read.
  expect(document.activeElement).not.toBe(field());
  expect(document.activeElement).not.toBe(document.body);
  expect(document.activeElement!.contains(field())).toBe(true);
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
  ["a limit refuses it", 422, "", 0, /nicht möglich/, 0],
  ["the server has failed", 200, "failed", 1, /nicht in Text umgewandelt/, 1],
  ["nothing was understood", 200, "completed", 1, /nichts verstanden/, 0],
  ["the server never finishes", 200, "processing", 121, /nicht in Text umgewandelt/, 1],
])("says so when %s, and reports only failures", async (_, code, state, wait, hint, reports) => {
  vi.useFakeTimers();
  microphone();
  server.respond = (path) =>
    path.endsWith("/generate_stt")
      ? Response.json({ job_id: "stt_1" }, { status: code })
      : Response.json({ status: state, text: " ", error: "Provider: 500" });
  show(dictating);
  await click("Diktieren");
  await click("Aufnahme beenden");
  await seconds(wait);
  expect(screen.getByText(hint)).toBeTruthy();
  expect(vi.mocked(captureMessage).mock.calls).toEqual(
    Array(reports).fill(["Dictation failed"]),
  );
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
  server.respond = (path) => {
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
  server.respond = (path) =>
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
  server.saved = [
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
  server.respond = (path) =>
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
  server.respond = () => Response.json({ status: "ready" });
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
  server.saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  server.respond = () => Response.json({ status: state }, { status: code });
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
  server.saved = [message({}), question, answer, { ...question, id: "q2" }];
  server.respond = () => Response.json({ status: "ready" });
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
  server.saved = [message({}), question, message({ id: "a1", result: "Ab 8 Uhr." })];
  server.respond = () => Response.json({ status: "ready", job_id: "1" });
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
