import { expect, test, type Page, type Route } from "@playwright/test";
import {
  chat,
  cors,
  customerPolicy,
  expectNoViolations,
  HERMINE,
  launcher,
  log,
  openAndAccept,
  openCustomerPage,
} from "./customerPage";
import { QUESTION, startHermine } from "./hermine";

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
    await expect(log(page).getByText("Antwort wird erstellt …")).toBeVisible();
    await hermine.step("Denkt nach", "done");
    await hermine.step("Sucht im Internet");
    const search = log(page).getByText("Sucht im Internet");
    await expect(search).toBeVisible();
    await hermine.step("Sucht im Internet", "done");
    await hermine.write("Das Rathaus hat");
    await expect(log(page).getByText("Das Rathaus hat")).toBeVisible();
    await expect(search).toBeHidden();
    await chat(page).getByRole("button", { name: "Arbeitsschritte" }).press("Enter");
    await expect(search).toBeVisible();

    const listener = hermine.listener();
    await page.reload();
    await launcher(page).click();
    await listener;
    await expect(log(page).getByText(QUESTION)).toBeVisible();
    await expect(log(page).getByText("Das Rathaus hat")).toBeVisible();
    await expect(
      chat(page).getByRole("button", { name: "Antwort anhalten" }),
    ).toBeVisible();

    const long = Array.from({ length: 40 }, (_, day) => `- Tag ${day}`);
    await hermine.write(long.join("\n"));
    // Follows the answer.
    await expect(log(page).getByText("Tag 39")).toBeInViewport();
    await log(page).evaluate((log) => (log.scrollTop = 0));
    await expect(
      chat(page).getByRole("button", { name: "Zum Ende springen" }),
    ).toBeVisible();
    await hermine.finish([...long, "- Schluss"].join("\n"));
    await expect(
      chat(page).getByRole("button", { name: "Senden" }),
    ).toBeVisible();
    // Whoever reads further up stays there.
    await expect(log(page).getByText("Schluss")).not.toBeInViewport();

    await page.reload();
    await launcher(page).click();
    await expect(log(page).getByText("Schluss")).toBeInViewport();
  });
}

test("stops an answer and keeps what is written", async ({ page }) => {
  const hermine = await startHermine(page);
  await openCustomerPage(page);
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: QUESTION }).click();
  await hermine.write("Das Rathaus hat");
  await expect(log(page).getByText("Das Rathaus hat")).toBeVisible();
  await chat(page).getByRole("button", { name: "Antwort anhalten" }).click();

  await expect(log(page).getByText("Abgebrochen")).toBeVisible();
  await expect(log(page).getByText("Das Rathaus hat")).toBeVisible();
  await expect(chat(page).getByRole("button", { name: "Senden" })).toBeVisible();
});

test("keeps a question that was not sent, and offers a new chat when this one is gone, on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const hermine = await startHermine(page);
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  const field = chat(page).getByRole("textbox");
  const again = chat(page).getByRole("button", { name: "Erneut versuchen" });
  const messages = `${HERMINE}/conversations/1/messages`;
  const offline = (route: Route) => route.abort();
  await page.route(messages, offline);
  await field.fill(QUESTION);
  await field.press("Enter");
  await expect(log(page).getByText("Nicht gesendet")).toBeInViewport();
  await expect(again).toBeInViewport();
  await expectNoViolations(page, "unsent question");

  await page.unroute(messages, offline);
  await again.press("Enter");
  await expect(log(page).getByText("Nicht gesendet")).toBeHidden();
  await hermine.finish("Ab 8 Uhr.");
  await expect(log(page).getByText("Ab 8 Uhr.")).toBeVisible();

  // Another tab deletes the chat.
  const gone = (route: Route) => route.fulfill({ status: 404, headers: cors });
  const conversation = `${HERMINE}/chat/conversations/1`;
  await page.route(messages, gone);
  await page.route(conversation, gone);
  await field.fill("Und am Samstag?");
  await field.press("Enter");
  await expect(chat(page).getByText(/^Der bisherige Chat ist/)).toBeInViewport();
  await expect(again).toBeHidden();
  await expectNoViolations(page, "chat that is gone");
  await page.unroute(conversation, gone);
  await chat(page).getByRole("status").getByRole("button", { name: "Neue Unterhaltung" }).click();
  await expect(field).toHaveValue("Und am Samstag?");
});

test("tries a failed answer again and creates a new one, with the keyboard", async ({
  page,
}) => {
  const hermine = await startHermine(page);
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: QUESTION }).click();
  await hermine.fail();
  await expect(log(page).getByText(/nicht erstellt werden/)).toBeVisible();
  await expectNoViolations(page, "failed answer");
  const again = async (name: string) => {
    const started = page.waitForResponse("**/rerun");
    await chat(page).getByRole("button", { name }).press("Enter");
    await started;
  };
  await again("Erneut versuchen");
  await expect(log(page).getByText("Antwort wird erstellt …")).toBeVisible();
  await hermine.finish("Ab 8 Uhr.");
  await expect(log(page).getByText("Ab 8 Uhr.")).toBeVisible();

  await again("Antwort neu erzeugen");
  await expect(log(page).getByText("Ab 8 Uhr.")).toBeHidden();
  await hermine.finish("Um 8.");
  await expect(log(page).getByText("Um 8.")).toBeVisible();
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
  expect(await log(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

  const bad = chat(page).getByRole("button", { name: "Antwort war nicht hilfreich" });
  await bad.click();
  await expect(bad).toHaveAttribute("aria-pressed", "true");
  await expect(chat(page).getByText("Danke für Ihre Bewertung.")).toBeInViewport();
  const comment = chat(page).getByRole("button", { name: "Kommentar schreiben" });
  await comment.click();
  const dialog = page.getByRole("dialog", { name: "Kommentar zur Antwort" });
  await dialog.getByRole("textbox").fill("Montag fehlt.");
  await dialog.getByRole("checkbox").check();
  await expectNoViolations(page, "comment");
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
  const given: MediaStream[] = [];
  // The first one is for the visitor.
  Object.assign(window, { isRecorded: () => given[0]?.active });
  navigator.mediaDevices.getUserMedia = async () => {
    const context = new AudioContext();
    const tone = new OscillatorNode(context);
    const microphone = new MediaStreamAudioDestinationNode(context);
    tone.connect(microphone);
    tone.start();
    given.push(microphone.stream);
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

/** The voice server. `busy` times there is no free line first. */
const answerCalls = async (page: Page, busy = 0) => {
  await page.route(`${HERMINE}/conversations/1/voice_session`, (route) =>
    route.fulfill({ json: { id: "7", ice_servers: [] }, headers: cors }),
  );
  await page.route(
    `${HERMINE}/conversations/1/voice_session/7/connect?locale=de`,
    async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      if (busy-- > 0) {
        return route.fulfill({ status: 503, json: { error: "capacity" }, headers: cors });
      }
      const { sdp } = route.request().postDataJSON();
      const answer = await page.evaluate(answerCall, sdp);
      return route.fulfill({ json: { type: "answer", sdp: answer }, headers: cors });
    },
  );
};

test("dictates a question into the field, on a phone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Without MediaRecorder on Linux");
  await page.setViewportSize({ width: 375, height: 700 });
  const hermine = await startHermine(page, { dictation: true });
  let recording: Buffer | null = null;
  let status: object = { status: "processing" };
  await page.route(`${HERMINE}/conversations/1/generate_stt`, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    recording = route.request().postDataBuffer();
    return route.fulfill({ json: { job_id: "stt_1" }, headers: cors });
  });
  await page.route(`${HERMINE}/conversations/1/stt_status?job_id=stt_1`, (route) =>
    route.fulfill({ json: status, headers: cors }),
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
  await chat(page).getByRole("button", { name: "Aufnahme beenden" }).click();
  // Nobody has to wait for the text.
  await chat(page).getByRole("button", { name: "Aufnahme verwerfen" }).click();
  await expect(chat(page).getByText(/in Text umgewandelt/)).toBeHidden();
  await chat(page).getByRole("button", { name: "Diktieren" }).click();
  await page.waitForTimeout(500);
  await chat(page).getByRole("button", { name: "Aufnahme beenden" }).click();
  // An Enter on the way out that comes too late sends nothing.
  await chat(page).getByRole("button", { name: "Aufnahme verwerfen" }).focus();
  status = { status: "completed", text: QUESTION };
  await expect(field).toHaveValue(QUESTION);
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue(QUESTION);
  await page.keyboard.press("Tab");
  await expect(field).toBeFocused();
  expect(recording!.length).toBeGreaterThan(500);
  expect(recording!.toString("latin1")).toMatch(/filename="recording\.(webm|mp4)"/);
  await page.keyboard.press("Enter");
  await hermine.finish("Ab 8 Uhr.");
  await expect(log(page).getByText("Ab 8 Uhr.")).toBeVisible();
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

test("offers no microphone where the page forbids it, and tells its owners why", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "The others do not know this header");
  const lines: string[] = [];
  page.on("console", (line) => lines.push(line.text()));
  await startHermine(page, { call: true, dictation: true });
  await openCustomerPage(page, { permissions: "microphone=()" });
  await openAndAccept(page);
  await expect(chat(page).getByRole("button", { name: "Senden" })).toBeVisible();
  await expect(chat(page).getByRole("button", { name: /Anrufen|Diktieren/ })).toHaveCount(0);
  expect(lines.filter((line) => line.includes("microphone=(self)"))).toHaveLength(1);
});

test("calls the assistant and shows afterwards what was said, on a phone", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "Without WebRTC on Linux");
  await page.setViewportSize({ width: 375, height: 700 });
  const hermine = await startHermine(page, { call: true });
  await answerCalls(page, 1);
  await page.addInitScript(toneAsMicrophone);
  await openCustomerPage(page, { policy: customerPolicy });
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: "Anrufen" }).click();
  const call = chat(page).getByRole("group", { name: "Sprachanruf" });
  await expect(call).toBeFocused();
  await call.getByRole("button", { name: "Anruf starten" }).click();
  await expect(call.getByText(/keine Leitung frei/)).toBeVisible();

  await call.getByRole("button", { name: "Anruf starten" }).click();
  await expect(call.getByText("Die KI spricht …")).toBeVisible();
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
  await expect(log(page).getByText("Um acht Uhr.")).toBeInViewport();
  await expect(chat(page).getByText("Sprachanruf")).toBeVisible();
  await page.waitForFunction(() => (window as any).assistant.said.includes('{"type":"bye"}'));
});

const isRecorded = (page: Page) => page.evaluate(() => (window as any).isRecorded());

for (const [change, act] of [
  ["replaces its content", () => document.body.replaceChildren()],
  [
    "hides the widget",
    () =>
      document
        .getElementById("hermine-chat-container")!
        .style.setProperty("display", "none"),
  ],
] as const) {
  test(`hangs up when the page ${change}`, async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Without WebRTC on Linux");
    await startHermine(page, { call: true });
    await answerCalls(page);
    await page.addInitScript(toneAsMicrophone);
    await openCustomerPage(page);
    await openAndAccept(page);
    await chat(page).getByRole("button", { name: "Anrufen" }).click();
    await chat(page).getByRole("button", { name: "Anruf starten" }).click();
    await expect(chat(page).getByText(/spricht …$/)).toBeVisible();
    expect(await isRecorded(page)).toBe(true);

    await page.evaluate(act);
    await expect.poll(() => isRecorded(page)).toBe(false);
    await page.waitForFunction(() => (window as any).assistant.said.includes('{"type":"bye"}'));
  });

  test(`ends a dictation when the page ${change}`, async ({ page, browserName }) => {
    test.skip(browserName === "webkit", "Without MediaRecorder on Linux");
    await startHermine(page, { dictation: true });
    await page.addInitScript(toneAsMicrophone);
    await openCustomerPage(page);
    await openAndAccept(page);
    await chat(page).getByRole("button", { name: "Diktieren" }).click();
    await expect(chat(page).getByText("Ich höre zu …")).toBeVisible();
    expect(await isRecorded(page)).toBe(true);

    await page.evaluate(act);
    await expect.poll(() => isRecorded(page)).toBe(false);
  });
}
