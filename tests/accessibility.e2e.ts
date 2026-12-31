import { expect, test } from "@playwright/test";
import {
  chat,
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
