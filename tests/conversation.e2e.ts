import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import {
  chat,
  conversation,
  cors,
  customerPolicy,
  HERMINE,
  launcher,
  openAndAccept,
  openCustomerPage,
} from "./customerPage";

const QUESTION = "Wann hat das Rathaus geöffnet?";

/** Stands in for hermine.ai with one conversation, which outlives the page. */
async function startHermine(page: Page, voice = {}) {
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

test.use({ locale: "de-DE" });

for (const width of [1280, 375]) {
  test(`asks a question, streams the answer and keeps it over a reload, ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    const hermine = await startHermine(page);
    await openCustomerPage(page, { policy: customerPolicy });
    await openAndAccept(page);
    await expect(chat(page)).toContainText("erstellt eine KI");

    await chat(page).getByRole("textbox").fill(QUESTION);
    await page.keyboard.press("Enter");
    await expect(chat(page).getByText("Antwort wird erstellt …")).toBeVisible();
    await hermine.step("Denkt nach", "done");
    await hermine.step("Sucht im Internet");
    const search = chat(page).getByText("Sucht im Internet");
    await expect(search).toBeVisible();
    await hermine.step("Sucht im Internet", "done");
    await hermine.write("Das Rathaus hat");
    await expect(chat(page).getByText("Das Rathaus hat")).toBeVisible();
    await expect(search).toBeHidden();
    await chat(page).getByRole("button", { name: "Arbeitsschritte" }).press("Enter");
    await expect(search).toBeVisible();

    const listener = hermine.listener();
    await page.reload();
    await launcher(page).click();
    await listener;
    await expect(chat(page).getByText(QUESTION)).toBeVisible();
    await expect(chat(page).getByText("Das Rathaus hat")).toBeVisible();
    await expect(
      chat(page).getByRole("button", { name: "Antwort anhalten" }),
    ).toBeVisible();

    const long = Array.from({ length: 40 }, (_, day) => `- Tag ${day}`);
    await hermine.write(long.join("\n"));
    // Follows the answer.
    await expect(chat(page).getByText("Tag 39")).toBeInViewport();
    await chat(page).getByRole("log").evaluate((log) => (log.scrollTop = 0));
    await expect(
      chat(page).getByRole("button", { name: "Zum Ende springen" }),
    ).toBeVisible();
    await hermine.finish([...long, "- Schluss"].join("\n"));
    await expect(
      chat(page).getByRole("button", { name: "Senden" }),
    ).toBeVisible();
    // Whoever reads further up stays there.
    await expect(chat(page).getByText("Schluss")).not.toBeInViewport();

    await page.reload();
    await launcher(page).click();
    await expect(chat(page).getByText("Schluss")).toBeInViewport();
  });
}

test("stops an answer and keeps what is written", async ({ page }) => {
  const hermine = await startHermine(page);
  await openCustomerPage(page);
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: QUESTION }).click();
  await hermine.write("Das Rathaus hat");
  await expect(chat(page).getByText("Das Rathaus hat")).toBeVisible();
  await chat(page).getByRole("button", { name: "Antwort anhalten" }).click();

  await expect(chat(page).getByText("Abgebrochen")).toBeVisible();
  await expect(chat(page).getByText("Das Rathaus hat")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Senden" })).toBeVisible();
});

test("tries a failed answer again and creates a new one, with the keyboard", async ({
  page,
}) => {
  const hermine = await startHermine(page);
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: QUESTION }).click();
  await hermine.fail();
  await expect(chat(page).getByText(/nicht erstellt werden/)).toBeVisible();
  const again = async (name: string) => {
    const started = page.waitForResponse("**/rerun");
    await chat(page).getByRole("button", { name }).press("Enter");
    await started;
  };
  await again("Erneut versuchen");
  await expect(chat(page).getByText("Antwort wird erstellt …")).toBeVisible();
  await hermine.finish("Ab 8 Uhr.");
  await expect(chat(page).getByText("Ab 8 Uhr.")).toBeVisible();

  await again("Antwort neu erzeugen");
  await expect(chat(page).getByText("Ab 8 Uhr.")).toBeHidden();
  await hermine.finish("Um 8.");
  await expect(chat(page).getByText("Um 8.")).toBeVisible();
});

test("shows the source of an answer, rates it and comments on it, on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const hermine = await startHermine(page);
  const feedback: unknown[] = [];
  await page.route(`${HERMINE}/**/messages/a1/feedback`, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    const { message } = route.request().postDataJSON();
    feedback.push(message);
    return route.fulfill({ json: { feedback: message }, headers: cors });
  });
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: QUESTION }).click();
  const name = "oeffnungszeiten-aller-stellen-der-stadtverwaltung-und-der-ortsteile-".repeat(3);
  const href = `https://www.rathaus.example/service/zeiten/${name}`;
  await hermine.finish(`Ab 8 Uhr [1](${href}).`);
  const source = chat(page).getByRole("list", { name: "Quellen" }).getByRole("link");
  await expect(source).toHaveText(`rathaus.example/service/zeiten/${name}`);
  await expect(source).toHaveAttribute("href", href);
  const log = chat(page).getByRole("log");
  expect(await log.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

  const bad = chat(page).getByRole("button", { name: "Antwort war nicht hilfreich" });
  await bad.click();
  await expect(bad).toHaveAttribute("aria-pressed", "true");
  await expect(chat(page).getByText("Danke für Ihre Bewertung.")).toBeInViewport();
  const comment = chat(page).getByRole("button", { name: "Kommentar schreiben" });
  await comment.click();
  const dialog = page.getByRole("dialog", { name: "Kommentar zur Antwort" });
  await dialog.getByRole("textbox").fill("Montag fehlt.");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Senden" }).click();
  await expect(dialog).toBeHidden();
  await expect(chat(page).getByText(/Kommentar ist angekommen/)).toBeInViewport();
  await expect(comment).toBeFocused();
  expect(feedback).toEqual([
    { sentiment: "negative" },
    { sentiment: "negative", comment: "Montag fehlt.", share_conversation: true },
  ]);
});

/** Runs in the page. A tone in place of the microphone, the browser asks no one. */
const toneAsMicrophone = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const context = new AudioContext();
    const tone = new OscillatorNode(context);
    const microphone = new MediaStreamAudioDestinationNode(context);
    tone.connect(microphone);
    tone.start();
    return microphone.stream;
  };
};

/** Runs in the page. The voice server: says that it speaks, and keeps what it gets. */
const answerCall = async (sdp: string) => {
  const peer = new RTCPeerConnection();
  const said: string[] = [];
  let analyser: AnalyserNode;
  const heard = () => {
    const samples = new Uint8Array(256);
    analyser?.getByteTimeDomainData(samples);
    return samples.some((sample) => Math.abs(sample - 128) > 8);
  };
  Object.assign(window, { assistant: { said, heard, peer } });
  peer.ontrack = ({ streams }) => {
    const context = new AudioContext();
    analyser = context.createAnalyser();
    context.createMediaStreamSource(streams[0]).connect(analyser);
  };
  peer.ondatachannel = ({ channel }) => {
    channel.onmessage = ({ data }) => said.push(data);
    channel.onopen = () => channel.send('{"type":"state","state":"speaking"}');
  };
  await peer.setRemoteDescription({ type: "offer", sdp });
  const voice = await navigator.mediaDevices.getUserMedia();
  peer.addTrack(voice.getTracks()[0], voice);
  await peer.setLocalDescription();
  while (peer.iceGatheringState !== "complete") {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return peer.localDescription!.sdp;
};

test("dictates a question into the field, on a phone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Without MediaRecorder on Linux");
  await page.setViewportSize({ width: 375, height: 700 });
  const hermine = await startHermine(page, { dictation: true });
  let recording: Buffer | null = null;
  await page.route(`${HERMINE}/conversations/1/generate_stt`, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    recording = route.request().postDataBuffer();
    return route.fulfill({ json: { job_id: "stt_1" }, headers: cors });
  });
  await page.route(`${HERMINE}/conversations/1/stt_status?job_id=stt_1`, (route) =>
    route.fulfill({ json: { status: "completed", text: QUESTION }, headers: cors }),
  );
  await page.addInitScript(toneAsMicrophone);
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  const field = chat(page).getByRole("textbox");
  await chat(page).getByRole("button", { name: "Diktieren" }).click();
  await expect(chat(page).getByText("Ich höre zu …")).toBeVisible();
  await expect(field).toBeHidden();
  // Also where nothing takes the focus, Escape only discards the recording.
  await chat(page).getByText("Ich höre zu …").click();
  await page.keyboard.press("Escape");
  await expect(field).toBeVisible();
  await chat(page).getByRole("button", { name: "Diktieren" }).click();
  await expect(field).toBeHidden();
  await page.waitForTimeout(500);
  await chat(page).getByRole("button", { name: "Aufnahme beenden" }).click();
  await expect(field).toHaveValue(QUESTION);
  await expect(field).toBeFocused();
  expect(recording!.length).toBeGreaterThan(500);
  expect(recording!.toString("latin1")).toMatch(/filename="recording\.(webm|mp4)"/);
  await page.keyboard.press("Enter");
  await hermine.finish("Ab 8 Uhr.");
  await expect(chat(page).getByText("Ab 8 Uhr.")).toBeVisible();
});

/** Half a second of silence as a WAV file. */
const silence = () => {
  const samples = 4000;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples, 40);
  return wav;
};

test("reads an answer aloud where the page forbids foreign audio", async ({
  page,
  browserName,
}) => {
  const hermine = await startHermine(page, { readAloud: true });
  let asked = 0;
  const answer = `${HERMINE}/conversations/1/messages/a1`;
  await page.route(`${answer}/generate_tts`, (route) =>
    route.fulfill({ json: { status: "generating" }, headers: cors }),
  );
  await page.route(`${answer}/tts_status`, (route) =>
    route.fulfill({
      json: { status: ++asked < 2 ? "generating" : "ready" },
      headers: cors,
    }),
  );
  await page.route(`${answer}/tts_audio`, (route) =>
    route.fulfill({ body: silence(), contentType: "audio/wav", headers: cors }),
  );
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: QUESTION }).click();
  await hermine.finish("Ab 8 Uhr.");
  const listen = chat(page).getByRole("button", { name: "Antwort vorlesen" });
  await listen.press("Enter");
  await expect(chat(page).getByText("Vorlesen wird vorbereitet …")).toBeVisible();
  await expect(chat(page).getByText("Vorlesen wird vorbereitet …")).toBeHidden();
  if (browserName === "firefox") {
    // Without an audio device, as in the container, time stands still there.
    await chat(page).getByRole("button", { name: "Vorlesen beenden" }).press("Enter");
  }
  // Otherwise it has played to its end.
  await expect(listen).toBeVisible();
  await expect(listen).toBeFocused();
  await expect(chat(page).getByText(/nicht vorgelesen/)).toBeHidden();
});

test("calls the assistant and shows afterwards what was said, on a phone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Without WebRTC on Linux");
  await page.setViewportSize({ width: 375, height: 700 });
  const hermine = await startHermine(page, { call: true });
  await page.route(`${HERMINE}/conversations/1/voice_session`, (route) =>
    route.fulfill({ json: { id: "7", ice_servers: [] }, headers: cors }),
  );
  let lines = 0;
  await page.route(
    `${HERMINE}/conversations/1/voice_session/7/connect?locale=de`,
    async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      if (lines++ === 0) {
        return route.fulfill({ status: 503, json: { error: "capacity" }, headers: cors });
      }
      const { sdp } = route.request().postDataJSON();
      return route.fulfill({
        json: { type: "answer", sdp: await page.evaluate(answerCall, sdp) },
        headers: cors,
      });
    },
  );
  await page.addInitScript(toneAsMicrophone);
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: "Anrufen" }).click();
  const call = chat(page).getByRole("group", { name: "Sprachanruf" });
  await expect(call).toBeFocused();
  await call.getByRole("button", { name: "Anruf starten" }).click();
  await expect(call.getByText(/keine Leitung frei/)).toBeVisible();

  await call.getByRole("button", { name: "Anruf starten" }).click();
  await expect(call.getByText("Der Assistent spricht …")).toBeVisible();
  // Without an audio device, as in the container, Firefox has no sound.
  const hears = (sound: boolean) =>
    browserName === "firefox" ||
    page.waitForFunction((sound) => (window as any).assistant.heard() === sound, sound);
  await hears(true);
  await call.getByRole("button", { name: "Stummschalten" }).click();
  await hears(false);
  await page.keyboard.press("Escape");
  await expect(call.getByText("Ihr Mikrofon ist stummgeschaltet.")).toBeVisible();

  hermine.say("Wann ist offen?", "Um acht Uhr.");
  await call.getByRole("button", { name: "Auflegen" }).click();
  await expect(chat(page).getByText("Um acht Uhr.")).toBeInViewport();
  await expect(chat(page).getByText("Sprachanruf")).toBeVisible();
  await page.waitForFunction(() => (window as any).assistant.said.includes('{"type":"bye"}'));
});
