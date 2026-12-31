import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  chat,
  conversation,
  cors,
  customerPolicy,
  expectNoViolations,
  HERMINE,
  launcher,
  log,
  openCustomerPage,
} from "./customerPage";
import { QUESTION, startHermine } from "./hermine";

test.use({ locale: "de-DE" });

for (const [name, settings] of [
  ["light", { theme: "light" }],
  ["dark", { theme: "dark" }],
  ["light with a yellow", { theme: "light", buttonBackgroundColor: "#ffd400" }],
  ["dark with a navy", { theme: "dark", buttonBackgroundColor: "navy" }],
] as const) {
  test(`has no violations that axe finds, ${name}`, async ({ page }) => {
    const hermine = await startHermine(page, {
      call: true,
      dictation: true,
      readAloud: true,
    });
    await openCustomerPage(page, {
      policy: customerPolicy,
      settings: {
        ...settings,
        teaserEnabled: true,
        withConversationManagement: true,
      },
    });
    const button = (name: string | RegExp) =>
      page.locator(".widget-root").getByRole("button", { name });
    await expect(button("Hinweis ausblenden")).toBeVisible();
    await expectNoViolations(page, "teaser");
    await launcher(page).click();
    await expect(button(/^Akzeptieren/)).toBeVisible();
    await expectNoViolations(page, "consent");
    await button(/^Akzeptieren/).click();
    await expectNoViolations(page, "start");

    await button(QUESTION).click();
    await hermine.step("Sucht im Internet");
    await expect(log(page).getByText("Sucht im Internet")).toBeVisible();
    await expectNoViolations(page, "step");
    await hermine.finish("Ab 8 Uhr [1](https://www.rathaus.example/zeiten).");
    await expect(chat(page).getByRole("list", { name: "Quellen" })).toBeVisible();
    await button("Antwort war hilfreich").hover();
    await expectNoViolations(page, "answer");

    await button("Datenschutz").click();
    await expectNoViolations(page, "menu");
    await button("Chat endgültig löschen").click();
    await button("Endgültig löschen").hover();
    await expectNoViolations(page, "deletion");
    await page.keyboard.press("Escape");
    await button("Anrufen").click();
    await button("Anruf starten").hover();
    await expectNoViolations(page, "call");
  });
}

// axe cannot judge the consent, it lies on a gradient. 4.55:1 on its colour.
test("darkens the links on every surface when the action colour is light", async ({
  page,
}) => {
  await openCustomerPage(page, { settings: { buttonBackgroundColor: "#ffd400" } });
  await launcher(page).click();
  const consent = chat(page).getByRole("region");
  await expect(consent).toHaveCSS("background-color", "rgb(247, 244, 239)");
  await expect(consent.getByRole("link")).toHaveCSS("color", "rgb(131, 109, 0)");
});

test("has no violations that axe finds when the chat cannot be loaded", async ({
  page,
}) => {
  await page.route(`${HERMINE}/chat/conversations/1`, (route) => route.abort());
  await openCustomerPage(page);
  await launcher(page).click();
  await expect(chat(page).getByRole("button", { name: "Erneut versuchen" })).toBeVisible();
  await expectNoViolations(page, "failed load");
});

const press = async (page: Page, key: string, target: Locator) => {
  for (let presses = 0; presses < 25; presses++) {
    await page.keyboard.press(key);
    if (await target.evaluate((it) => it.matches(":focus"))) return;
  }
  throw new Error(`${key} does not reach ${target}`);
};

const WIDE_ANSWER = [
  `| ${"Dienststelle | ".repeat(12)}`,
  `|${"---|".repeat(12)}`,
  `| ${"Einwohnermeldeamt | ".repeat(12)}`,
].join("\n");

for (const width of [1280, 375]) {
  test(`can be used with the keyboard alone, ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const hermine = await startHermine(page);
    await openCustomerPage(page, { policy: customerPolicy });
    await page.evaluate(() =>
      document.body.insertAdjacentHTML("afterbegin", '<a href="#x">Aktuelles</a>'),
    );
    const button = (name: string | RegExp) => chat(page).getByRole("button", { name });

    await expect(launcher(page)).toBeVisible();
    await press(page, "Tab", launcher(page));
    await page.keyboard.press("Enter");
    await expect(chat(page)).toBeFocused();
    await expect(button(/^Akzeptieren/)).toBeVisible();
    await press(page, "Tab", button(/^Akzeptieren/));
    await page.keyboard.press("Enter");
    const field = chat(page).getByRole("textbox");
    await expect(field).toBeFocused();
    await page.keyboard.type(QUESTION);
    await page.keyboard.press("Enter");
    await hermine.finish(WIDE_ANSWER);

    const table = chat(page).getByRole("table").last();
    await expect(table).toContainText("Einwohnermeldeamt");
    await press(page, "Shift+Tab", table);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => table.evaluate((it) => it.scrollLeft)).toBeGreaterThan(0);
    await expectNoViolations(page, "wide answer");

    await press(page, "Tab", button("Datenschutz"));
    await page.keyboard.press("Enter");
    await press(page, "Tab", button("Datenschutzhinweis anzeigen"));
    await page.keyboard.press("Enter");
    const notice = page.getByRole("dialog", { name: "Datenschutzhinweis" });
    // Not at the first link, which comes after the text.
    await expect(notice.getByRole("heading")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(notice).toBeHidden();
    await expect(button("Datenschutz")).toBeFocused();

    if (width === 1280) {
      // The window leaves the page in sight, so the way there is open.
      await expect(chat(page)).toHaveAttribute("aria-modal", "false");
      await press(page, "Tab", launcher(page));
      await press(page, "Shift+Tab", button("Vollbild"));
      await page.keyboard.press("Enter");
    }
    await expect(chat(page)).toHaveAttribute("aria-modal", "true");
    const first = button("Neue Unterhaltung");
    const last = chat(page).getByRole("link", { name: "hermine.ai" });
    await press(page, "Tab", last);
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(last).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(launcher(page)).toBeFocused();
  });
}

test("can be read with a zoom of 400 %", async ({ page }) => {
  // 1280 x 1024.
  await page.setViewportSize({ width: 320, height: 256 });
  const privacyDisclaimer = "Ihre Nachrichten werden gespeichert. ".repeat(30);
  await page.route(`${HERMINE}/chat/conversations/1`, (route) =>
    route.fulfill({ json: { ...conversation, privacyDisclaimer }, headers: cors }),
  );
  await openCustomerPage(page);
  await launcher(page).click();
  const consent = chat(page).getByRole("region");
  await consent.scrollIntoViewIfNeeded();
  expect((await consent.boundingBox())!.height).toBeGreaterThan(80);
  await chat(page).getByRole("button", { name: /^Akzeptieren/ }).click();
  expect((await log(page).boundingBox())!.height).toBeGreaterThan(120);
  expect(await chat(page).evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
  await chat(page).getByRole("button", { name: "Datenschutz" }).click();
  await chat(page).getByRole("button", { name: "Datenschutzhinweis anzeigen" }).click();
  const notice = page.getByRole("dialog", { name: "Datenschutzhinweis" });
  const text = notice.locator("[tabindex='0']");
  await press(page, "Tab", text);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => text.evaluate((it) => it.scrollTop)).toBeGreaterThan(0);
});
