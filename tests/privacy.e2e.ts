import { expect, test } from "@playwright/test";
import {
  chat,
  customerPolicy,
  launcher,
  openCustomerPage,
} from "./customerPage";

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
