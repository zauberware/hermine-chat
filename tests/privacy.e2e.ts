import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  agent,
  chat,
  cors,
  customerPolicy,
  expectNoViolations,
  HERMINE,
  IMAGE,
  launcher,
  log,
  openAndAccept,
  openCustomerPage,
} from "./customerPage";
import { QUESTION, startHermine } from "./hermine";

test.use({ locale: "de-DE" });

for (const width of [1280, 375]) {
  test(`asks for the consent before the first question and again after its time, ${width}px`, async ({
    page,
  }) => {
    await page.clock.install();
    await page.setViewportSize({ width, height: 700 });
    await openCustomerPage(page, {
      policy: customerPolicy,
      settings: { privacyDisclaimerTtlHours: 24 },
    });
    const field = chat(page).getByRole("textbox");
    const accept = chat(page).getByRole("button", { name: "Akzeptieren" });

    await launcher(page).click();
    await expect(chat(page)).toContainText("Es antwortet eine KI.");
    await expect(field).toBeHidden();
    await accept.click();
    await expect(field).toBeFocused();

    await page.reload();
    await launcher(page).click();
    await expect(field).toBeVisible();

    await chat(page).getByRole("button", { name: "Chat schließen" }).click();
    await page.clock.fastForward("25:00:00");
    await launcher(page).click();
    await expect(accept).toBeVisible();
    await expect(field).toBeHidden();
  });
}

test("creates no chat and opens no connection before the consent, also with a teaser and the picture", async ({
  page,
}) => {
  const sockets: string[] = [];
  const requests = await openCustomerPage(page, {
    policy: customerPolicy,
    settings: { teaserEnabled: true, floatingButtonIcon: "image" },
  });
  await page.routeWebSocket(/.*/, (socket) => {
    sockets.push(socket.url());
  });
  const toHermine = () =>
    requests.filter((url) => url.startsWith(HERMINE) && url !== IMAGE);
  await expect(launcher(page).locator("img")).toBeVisible();
  await launcher(page).click();
  await expect(chat(page)).toContainText("Willkommen im Rathaus.");
  await page.waitForTimeout(300);
  expect(toHermine()).toEqual([`${HERMINE}/chat/agent`]);
  expect(sockets).toEqual([]);

  await chat(page).getByRole("button", { name: "Akzeptieren" }).click();
  await expect(chat(page).getByRole("textbox")).toBeFocused();
  await expect.poll(() => sockets).toEqual([`${HERMINE.replace("http", "ws")}/cable`]);
  expect(toHermine()).toEqual([
    `${HERMINE}/chat/agent`,
    `${HERMINE}/c/account/agent/new`,
    `${HERMINE}/chat/conversations/1`,
  ]);
});

for (const width of [1280, 375]) {
  test(`asks for each agent, after a withdrawal and for a new notice, ${width}px`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await openCustomerPage(page, { settings: { agentSlug: "first" } });
    const accept = chat(page).getByRole("button", { name: "Akzeptieren" });
    const field = chat(page).getByRole("textbox");
    const open = async (agentSlug: string) => {
      await openCustomerPage(page, { settings: { agentSlug } });
      await launcher(page).click();
    };
    await openAndAccept(page);
    await open("second");
    await expect(accept).toBeVisible();
    await expect(field).toBeHidden();
    await open("first");
    await expect(field).toBeVisible();

    const otherTab = await context.newPage();
    await openCustomerPage(otherTab, { settings: { agentSlug: "first" } });
    await launcher(otherTab).click();
    await expect(chat(otherTab).getByRole("textbox")).toBeVisible();

    await chat(page).getByRole("button", { name: "Datenschutz" }).click();
    await chat(page).getByRole("button", { name: "Zustimmung widerrufen" }).click();
    await expect(chat(page)).toContainText("Ihre Zustimmung ist widerrufen.");
    for (const tab of [page, otherTab]) {
      await expect(chat(tab).getByRole("button", { name: "Akzeptieren" })).toBeVisible();
      await expect(chat(tab).getByRole("textbox")).toBeHidden();
    }

    await accept.click();
    await expect(field).toBeFocused();
    await open("first");
    await expect(field).toBeVisible();
    await openCustomerPage(page, { settings: { agentSlug: "first" } });
    await page.route(`${HERMINE}/chat/agent`, (route) =>
      route.fulfill({
        json: { ...agent, privacyDisclaimer: "Neuer Hinweis." },
        headers: cors,
      }),
    );
    await launcher(page).click();
    await expect(chat(page)).toContainText("Neuer Hinweis.");
    await expect(field).toBeHidden();
  });
}

for (const width of [1280, 375]) {
  test(`exports the chat, then deletes it and starts a new one, ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await openCustomerPage(page, { policy: customerPolicy });
    /** What only the owner of the chat may ask for. */
    const asked: string[] = [];
    let status = 500;
    await page.route(
      /\/chat\/conversations\/1(\/export)?$/,
      async (route, request) => {
        const method = request.method();
        const isExport = request.url().endsWith("/export");
        // The question of the browser whether the page may ask for this.
        if (method === "OPTIONS") return route.fallback();
        if (method !== "DELETE" && !isExport) return route.fallback();
        const token = await request.headerValue("X-Conversation-Token");
        asked.push(`${method} ${token}`);
        return route.fulfill({
          status: isExport ? 200 : status,
          json: { export: "1" },
          headers: cors,
        });
      },
    );
    await openAndAccept(page);
    const trigger = chat(page).getByRole("button", { name: "Datenschutz" });
    const choose = async (name: string) => {
      await trigger.click();
      await chat(page).getByRole("button", { name }).click();
    };

    // The menu, then the notice: Escape closes only them.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await choose("Datenschutzhinweis anzeigen");
    const notice = page.getByRole("dialog", { name: "Datenschutzhinweis" });
    await expect(notice).toContainText("Es antwortet eine KI.");
    // It stays in the window and covers the chat, not the page.
    const inside = (await notice.boundingBox())!;
    const around = (await chat(page).first().boundingBox())!;
    expect(Math.abs(inside.width - around.width)).toBeLessThanOrEqual(2);
    expect(Math.abs(inside.height - around.height)).toBeLessThanOrEqual(2);
    await page.keyboard.press("Escape");
    await expect(notice).toBeHidden();
    await expect(trigger).toBeFocused();

    const download = page.waitForEvent("download");
    await choose("Meine Daten herunterladen");
    const file = await download;
    expect(file.suggestedFilename()).toBe("hermine-data-export-1.json");
    expect(await readFile(await file.path(), "utf8")).toBe('{"export":"1"}');
    await expect(chat(page)).toContainText("Ihre Daten wurden heruntergeladen");

    const question = page.getByRole("alertdialog");
    await choose("Chat endgültig löschen");
    // Enter must not delete anything by accident.
    await expect(question.getByText("Abbrechen")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await expect(trigger).toBeFocused();

    await choose("Chat endgültig löschen");
    await question.getByText("Endgültig löschen", { exact: true }).click();
    await expect(question).toContainText("konnte nicht gelöscht werden");
    expect(asked).toEqual(["GET token", "DELETE token"]);

    // Nothing can be called off any more.
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(`${HERMINE}/chat/conversations/1`, async (route) => {
      if (route.request().method() === "DELETE") await answered;
      return route.fallback();
    });
    status = 200;
    await page.route(`${HERMINE}/c/*/*/new`, (route) =>
      route.fulfill({
        json: { conversation_id: "2", ownership_token: "token" },
        headers: cors,
      }),
    );
    const next = page.waitForRequest(`${HERMINE}/chat/conversations/2`);
    await question.getByText("Endgültig löschen", { exact: true }).click();
    await expect(question).toContainText("Wird gelöscht …");
    // The browser closes it at the second try, whatever the first one was told.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    await expect(question).toBeVisible();
    answer();
    await next;
    await expect(question).toBeHidden();
    await expect(chat(page)).toContainText("Chat wurde endgültig gelöscht");
    await expect(chat(page)).toContainText(agent.prompts[0]!);
    await expect(chat(page)).toBeFocused();
    expect(
      await page.evaluate(() =>
        localStorage.getItem("hermine_chat_conversation:account/agent"),
      ),
    ).toBe('{"id":"2","token":"token"}');
  });
}

for (const width of [1280, 375]) {
  test(`asks before a new conversation leaves the last one behind, ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    const hermine = await startHermine(page);
    await openCustomerPage(page, { policy: customerPolicy });
    const deleted: string[] = [];
    await page.route(/\/chat\/conversations\/\d+$/, async (route, request) => {
      if (request.method() !== "DELETE") return route.fallback();
      deleted.push(request.url());
      return route.fulfill({ json: {}, headers: cors });
    });
    let id = 1;
    await page.route(`${HERMINE}/c/*/*/new`, (route) =>
      route.fulfill({
        json: { conversation_id: String(id++), ownership_token: "token" },
        headers: cors,
      }),
    );
    const startNew = chat(page).getByRole("button", { name: "Neue Unterhaltung" });
    const question = page.getByRole("alertdialog");
    await openAndAccept(page);
    await chat(page).getByRole("button", { name: QUESTION }).click();
    await hermine.finish("Ab 8 Uhr.");
    await expect(log(page)).toContainText("Ab 8 Uhr.");

    await startNew.click();
    await expect(question).toContainText("bleibt er auf dem Server gespeichert");
    // Enter must neither delete anything nor leave the chat.
    await expect(question.getByText("Abbrechen")).toBeFocused();
    for (const button of await question.getByRole("button").all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await expectNoViolations(page, "question");
    await page.keyboard.press("Escape");
    await expect(log(page)).toContainText("Ab 8 Uhr.");
    await expect(startNew).toBeFocused();

    await startNew.click();
    await question.getByText("Löschen und neu beginnen").click();
    await expect(chat(page)).toContainText("Chat wurde endgültig gelöscht");
    await expect(log(page)).not.toContainText("Ab 8 Uhr.");
    expect(deleted).toEqual([`${HERMINE}/chat/conversations/1`]);

    // Nothing was asked yet.
    await expect(chat(page).getByRole("textbox")).toBeVisible();
    await startNew.click();
    await expect.poll(() => id).toBe(4);
    await expect(question).toBeHidden();
    expect(deleted).toHaveLength(1);
  });
}

test("leaves the page usable when it closes the chat during a deletion", async ({
  page,
}) => {
  await openCustomerPage(page);
  // Never answered.
  await page.route(`${HERMINE}/chat/conversations/1`, (route) =>
    route.request().method() === "DELETE" ? undefined : route.fallback(),
  );
  await openAndAccept(page);
  await chat(page).getByRole("button", { name: "Datenschutz" }).click();
  await chat(page).getByRole("button", { name: "endgültig löschen" }).click();
  await page.getByRole("button", { name: "Endgültig löschen" }).click();
  await launcher(page).evaluate((button: HTMLElement) => button.click());
  await expect(chat(page)).toBeHidden();
  // Not with the first attempt, the browser tells late that the dialog is closed.
  await page.waitForTimeout(100);
  await page.getByRole("heading").click({ timeout: 2000 });
});
