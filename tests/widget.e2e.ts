import { expect, test, type Page } from "@playwright/test";
import {
  chat,
  customerPolicy,
  fontFaces,
  HERMINE,
  hostileCss,
  IMAGE,
  launcher,
  openAndAccept,
  openCustomerPage,
  openRealPage,
  PAGE,
  settle,
  WIDGET,
} from "./customerPage";

/** Every resolved style of every element of the widget, variables left out. */
const readStyles = (page: Page) =>
  page.locator(".widget-root").evaluate((root) =>
    [root, ...root.querySelectorAll("*")].flatMap((element) =>
      ["", "::before"].flatMap((pseudo) => {
        const styles = getComputedStyle(element, pseudo || null);
        return Array.from(styles)
          .filter((name) => !name.startsWith("--"))
          .map(
            (name) =>
              `${element.tagName}${pseudo} ${name}: ${styles.getPropertyValue(name)}`,
          );
      }),
    ),
  );

/** Collects what the content security policy refuses, call it before the page opens. */
const watchViolations = async (page: Page) => {
  const violations: string[] = [];
  await page.exposeFunction("reportViolation", (violation: string) =>
    violations.push(violation),
  );
  await page.addInitScript(() => {
    const { reportViolation } = window as never as {
      reportViolation(violation: string): void;
    };
    document.addEventListener("securitypolicyviolation", (event) =>
      reportViolation(
        `${event.effectiveDirective} ${event.blockedURI.split("?")[0]} by ${event.sourceFile}`,
      ),
    );
  });
  return violations;
};

/** Before the check for violations: a refused image fails first, its report comes later. */
const expectFontsAndImage = async (page: Page) => {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.fonts]
          .filter(({ family }) => family.includes("Hermine "))
          .map(({ status }) => status),
      ),
    )
    .toEqual(["loaded", "loaded"]);
  const image = chat(page).locator("img");
  // Soft, so that the report of the policy is shown as well.
  await expect.soft(image).toBeVisible();
  await expect.soft(image).toHaveJSProperty("naturalWidth", 40);
};

/** The distance of the button to the edges of the screen. */
const expectSpacing = async (
  page: Page,
  expected: { right: number; bottom: number },
) => {
  const { width, height } = page.viewportSize()!;
  const box = (await launcher(page).boundingBox())!;
  expect(width - box.x - box.width).toBeCloseTo(expected.right);
  expect(height - box.y - box.height).toBeCloseTo(expected.bottom);
};

/** Compares with the same widget on an empty page, without a shadow root. */
const expectUntouchedLooks = async (page: Page, { focus = false } = {}) => {
  if (focus) await launcher(page).focus();
  await settle(page);
  const actual = await readStyles(page);

  const { html, css } = await page
    .locator("#hermine-chat-container")
    .evaluate(({ shadowRoot }) => ({
      html: shadowRoot!.innerHTML,
      // Without the last rule, which replaces @property: here the browser reads @property itself.
      css: Array.from(
        shadowRoot!.adoptedStyleSheets[0].cssRules,
        ({ cssText }) => cssText,
      ).slice(0, -1),
    }));
  // In a page of its own, WebKit keeps the policy of the one before.
  const reference = await page.context().newPage();
  await reference.setContent(
    `<!doctype html><style>${fontFaces}${css.join("\n")}</style>${html}`,
  );
  await reference.evaluate(() =>
    Promise.all(Array.from(document.fonts, (font) => font.load())),
  );
  if (focus) await launcher(reference).focus();
  await settle(reference);

  expect(actual).toEqual(await readStyles(reference));
};

test("looks the same on a hostile page as without a shadow root", async ({
  page,
}) => {
  // The ring of the focus needs Tailwind's initial values.
  await openCustomerPage(page, {
    css: hostileCss,
    policy: customerPolicy,
    settings: { location: "center" },
  });
  await openAndAccept(page);
  await expect(chat(page).locator("img")).toBeVisible();
  await expectUntouchedLooks(page, { focus: true });
});

for (const [name, policy] of [
  ["the policy of a customer", customerPolicy],
  [
    "a strict policy",
    // Without any 'unsafe-inline', data: only for the icon of the page.
    `default-src 'none'; style-src 'self'; img-src data: https://app.hermine.ai; connect-src https://app.hermine.ai; script-src 'nonce-embed' ${WIDGET}`,
  ],
]) {
  test(`is one file and runs under ${name}`, async ({ page }) => {
    const violations = await watchViolations(page);
    const requests = await openCustomerPage(page, { policy });
    await expect(launcher(page)).toHaveAccessibleName("Chat");
    await openAndAccept(page);

    await expectFontsAndImage(page);
    expect(violations).toEqual([]);
    expect(requests).toEqual([
      PAGE,
      `${PAGE}page.css`,
      WIDGET,
      `${HERMINE}/chat/agent`,
      IMAGE,
      `${HERMINE}/c/account/agent/new`,
      `${HERMINE}/chat/conversations/1`,
    ]);
  });
}

test.describe("on a real page", () => {
  const address = process.env.REAL_PAGE;
  test.skip(!address, "needs REAL_PAGE, see README.md");
  // Requests of a service worker would get past the test.
  test.use({ serviceWorkers: "block" });

  test("runs under its policy and keeps its looks", async ({
    context,
    page,
  }, testInfo) => {
    // Pages can violate their own policy. By the source alone they cannot be told
    // apart: Chromium names none for an image, so the page is loaded without the widget too.
    const pageAlone = await context.newPage();
    const ownViolations = await watchViolations(pageAlone);
    await pageAlone.route(WIDGET, (route) => route.abort());
    await openRealPage(pageAlone, address!);
    await pageAlone.waitForLoadState("networkidle");
    if (ownViolations.length > 0) {
      console.log("Refused without the widget too:", ownViolations);
    }

    const violations = await watchViolations(page);
    await openRealPage(page, address!);
    await openAndAccept(page);

    await expectFontsAndImage(page);
    expect(violations.filter((it) => !ownViolations.includes(it))).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath("page.png") });
    // Without the focus, a cookie banner may keep it to itself.
    await expectUntouchedLooks(page);
  });
});

test("has no measures and variables that the page can change", async ({
  page,
}) => {
  await openCustomerPage(page);
  await expect(launcher(page)).toBeVisible();
  const css = await page
    .locator("#hermine-chat-container")
    .evaluate(({ shadowRoot }) =>
      Array.from(
        shadowRoot!.adoptedStyleSheets[0].cssRules,
        ({ cssText }) => cssText,
      ).join("\n"),
    );
  expect(css).toContain("px");
  expect(css.match(/.*\drem.*/g)).toBeNull();
  // The page can register any other name with @property.
  expect(css.match(/(?<![\w-])--(?!hermine-|tw-)[\w-]+/g)).toBeNull();
});

test("puts the button where the settings of version 1 say", async ({
  page,
}) => {
  await openCustomerPage(page, {
    settings: {
      spacingBottom: "30px",
      spacingRight: "10%",
      floatingButtonWidth: 80,
      floatingButtonHeight: "5rem",
      chatTitle: "Chat der Stadt",
    },
  });
  const box = await launcher(page).boundingBox();
  expect(box!.width).toBeCloseTo(80);
  expect(box!.height).toBeCloseTo(80);
  await expectSpacing(page, {
    right: page.viewportSize()!.width / 10,
    bottom: 30,
  });
});

test("takes a spacing without a unit for px, as version 1 did", async ({
  page,
}) => {
  await openCustomerPage(page, {
    settings: { spacingBottom: 30, spacingRight: 40 },
  });
  await expectSpacing(page, { right: 40, bottom: 30 });
});

test("does not take its place from a variable of the page", async ({
  page,
}) => {
  await openCustomerPage(page, {
    css: ":root { --hermine-spacing-right: 300px; --hermine-spacing-bottom: 200px }",
  });
  await expectSpacing(page, { right: 24, bottom: 24 });
});

test("sits at the top with location top", async ({ page }) => {
  await openCustomerPage(page, {
    settings: { location: "top", spacingTop: "50px" },
  });
  expect((await launcher(page).boundingBox())!.y).toBeCloseTo(50);
});

test("shows the focus on light and on dark pages", async ({ page }) => {
  await openCustomerPage(page);
  await expect(launcher(page)).toHaveCSS("outline-style", "none");
  await launcher(page).focus();
  await expect(launcher(page)).toHaveCSS("outline-style", "solid");
  await expect(launcher(page)).toHaveCSS("outline-color", "rgb(28, 28, 28)");
  await expect(launcher(page)).toHaveCSS(
    "box-shadow",
    /rgb\(255, 255, 255\) 0px 0px 0px 2px/,
  );
});

for (const spacingTop of [undefined, "50px"]) {
  test(`sits in the middle of the edge with location center, spacingTop ${spacingTop}`, async ({
    page,
  }) => {
    await openCustomerPage(page, {
      settings: { location: "center", spacingTop },
    });
    const box = await launcher(page).boundingBox();
    expect(box!.y + box!.height / 2).toBeCloseTo(
      page.viewportSize()!.height / 2 + (spacingTop ? 50 : 0),
    );
  });
}

test("leaves the page usable next to the button", async ({ page }) => {
  await openCustomerPage(page);
  await expect(launcher(page)).toBeVisible();
  const box = (await launcher(page).boundingBox())!;
  const found = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.id,
    [box.x - 5, box.y + 20],
  );
  expect(found).not.toBe("hermine-chat-container");
});

for (const location of ["top", "bottom"] as const) {
  test(`shows the tooltip on the screen while the pointer or the focus is on the button, ${location}`, async ({
    page,
  }) => {
    await openCustomerPage(page, {
      settings: { location, floatingButtonTooltipText: "Fragen Sie uns" },
    });
    const tooltip = page.getByText("Fragen Sie uns");
    await expect(tooltip).toBeHidden();
    await launcher(page).hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toBeInViewport({ ratio: 1 });
    await page.mouse.move(0, 0);
    await expect(tooltip).toBeHidden();
    await launcher(page).focus();
    await expect(tooltip).toBeVisible();

    // It can cover something: the pointer may go there, and Escape puts it away.
    await tooltip.hover();
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await expect(tooltip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tooltip).toBeHidden();
    await page.mouse.move(0, 0);
    await launcher(page).hover();
    await expect(tooltip).toBeVisible();
  });
}

for (const location of ["bottom", "center"] as const) {
  test(`stays in the corner of a phone as in version 1, ${location}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await openCustomerPage(page, {
      settings: { location, spacingBottom: "120px", spacingRight: "200px" },
    });
    await expectSpacing(page, { right: 10, bottom: 10 });
  });
}

for (const [layer, onTop] of [
  [9998, "DIV"],
  [10000, "H1"],
] as const) {
  // Above the content, below for example a cookie banner.
  test(`lies on layer 9999 as in version 1, page on ${layer}`, async ({
    page,
  }) => {
    await openCustomerPage(page, {
      css: `h1 { position: fixed; inset: 0; margin: 0; z-index: ${layer} }`,
    });
    await expect(launcher(page)).toBeVisible();
    const box = await launcher(page).boundingBox();
    const found = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.tagName,
      [box!.x + 20, box!.y + 20],
    );
    expect(found).toBe(onTop);
  });
}

test("can be hidden by the page as in version 1", async ({ page }) => {
  await openCustomerPage(page, {
    css: "@media (max-width: 600px) { #hermine-chat-container { display: none } }",
  });
  await expect(launcher(page)).toBeVisible();
  await page.setViewportSize({ width: 500, height: 700 });
  await expect(launcher(page)).toBeHidden();
  await page.setViewportSize({ width: 800, height: 700 });
  await expect(launcher(page)).toBeVisible();
  const host = page.locator("#hermine-chat-container");
  await host.evaluate(
    (element: HTMLElement) => (element.style.visibility = "hidden"),
  );
  await expect(launcher(page)).toBeHidden();
  await host.evaluate(
    (element: HTMLElement) => (element.style.visibility = ""),
  );
  await expect(launcher(page)).toBeVisible();
  await host.evaluate((element: HTMLElement) => (element.hidden = true));
  await expect(launcher(page)).toBeHidden();
});

const wine = "rgb(160, 31, 83)";
const white = "rgb(255, 255, 255)";
const ink = "rgb(28, 28, 28)";
for (const [name, settings, background, colour] of [
  ["none", {}, wine, white],
  ["a short hex value", { buttonBackgroundColor: "#08f" }, "rgb(0, 136, 255)", ink],
  [
    "a red, too dark for ink and too light for white, so a little darker",
    { buttonBackgroundColor: "#ff0000" },
    "rgb(235, 0, 0)",
    white,
  ],
  [
    "an orange, too light for a white icon",
    { buttonBackgroundColor: "#ff8800" },
    "rgb(255, 136, 0)",
    ink,
  ],
  [
    "a light surface of version 1, then a colour",
    { messageBackgroundColor: "#e5e7eb", chatTitleColor: "navy" },
    "rgb(0, 0, 128)",
    white,
  ],
  [
    "a variable of the page",
    { buttonBackgroundColor: "var(--primary)" },
    "rgb(0, 128, 0)",
    white,
  ],
  [
    "an unknown variable",
    { buttonBackgroundColor: "var(--missing)" },
    wine,
    white,
  ],
  [
    "a mistake, then a colour",
    { buttonBackgroundColor: "#12", messageBackgroundColor: "navy" },
    "rgb(0, 0, 128)",
    white,
  ],
  ["a transparent one", { chatTitleColor: "transparent" }, wine, white],
] as const) {
  test(`takes over the action colour: ${name}`, async ({ page }) => {
    await openCustomerPage(page, {
      css: ":root { --primary: green }",
      settings,
    });
    await expect(launcher(page)).toHaveCSS("background-color", background);
    await expect(launcher(page)).toHaveCSS("color", colour);
  });
}

test("keeps the icon readable while the pointer is on the button", async ({
  page,
}) => {
  await openCustomerPage(page, {
    settings: { buttonBackgroundColor: "#ff8800" },
  });
  await expect(launcher(page)).toHaveCSS("color", ink);
  await launcher(page).hover();
  await expect(launcher(page)).toHaveCSS(
    "background-color",
    "rgb(255, 160, 51)",
  );
});

for (const location of ["top", "center", "bottom"] as const) {
  test(`keeps teaser, window and button on a low screen, ${location}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 400 });
    await openCustomerPage(page, {
      settings: { location, teaserEnabled: true },
    });
    const teaser = page.getByRole("button", { name: /^(Hallo|Hello)!/ });
    await expect(teaser).toBeInViewport({ ratio: 1 });
    await expect(launcher(page)).toBeInViewport({ ratio: 1 });

    await teaser.click();
    await expect(teaser).toBeHidden();
    await expect(chat(page)).toBeInViewport({ ratio: 1 });
    await expect(chat(page)).toBeFocused();
    await expect(launcher(page)).toBeInViewport({ ratio: 1 });
    const window = (await chat(page).boundingBox())!;
    const button = (await launcher(page).boundingBox())!;
    expect(
      window.y + window.height <= button.y ||
        button.y + button.height <= window.y ||
        window.x + window.width <= button.x,
    ).toBe(true);
  });
}

test("keeps the close button of a long teaser on a low screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 400 });
  await openCustomerPage(page, {
    settings: { teaserEnabled: true, teaserSubText: "Sehr lang. ".repeat(60) },
  });
  const dismiss = page.getByRole("button", { name: /^(Hinweis|Hide)/ });
  await expect(dismiss).toBeInViewport({ ratio: 1 });
  await expect(launcher(page)).toBeInViewport({ ratio: 1 });
  const teaser = page.getByRole("button", { name: /Sehr lang/ });
  await teaser.hover();
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => teaser.evaluate(({ scrollTop }) => scrollTop))
    .toBeGreaterThan(0);
});

test("moves the focus without moving the page", async ({ page }) => {
  await openCustomerPage(page, {
    css: "body { height: 5000px }",
    settings: { teaserEnabled: true },
  });
  await expect(launcher(page)).toBeVisible();
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<button class="hermine-chat-opener">Fragen</button>',
    ),
  );
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.getByRole("button", { name: /^(Hinweis|Hide)/ }).click();
  await expect(launcher(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(1500);

  const opener = page.getByText("Fragen", { exact: true });
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(chat(page)).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(1500);

  await launcher(page).click();
  await expect(chat(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(1500);
});

test("fills the screen on request and always on a phone", async ({ page }) => {
  await openCustomerPage(page);
  await launcher(page).click();
  await chat(page)
    .getByRole("button", { name: /^(Vollbild|Full screen)$/ })
    .click();
  const { width, height } = page.viewportSize()!;
  expect(await chat(page).boundingBox()).toEqual({ x: 0, y: 0, width, height });
  await expect(launcher(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(launcher(page)).toBeFocused();

  await page.setViewportSize({ width: 375, height: 700 });
  await launcher(page).click();
  expect(await chat(page).boundingBox()).toEqual({
    x: 0,
    y: 0,
    width: 375,
    height: 700,
  });
  await expect(launcher(page)).toBeHidden();
  await expect(
    chat(page).getByRole("button", { name: /full screen/i }),
  ).toHaveCount(0);
});

test("keeps the action colour on a dark widget", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openCustomerPage(page, { settings: { theme: "auto" } });
  await expect(launcher(page)).toHaveCSS(
    "background-color",
    "rgb(194, 58, 111)",
  );
  await openCustomerPage(page, {
    settings: { theme: "auto", buttonBackgroundColor: "navy" },
  });
  await expect(launcher(page)).toHaveCSS("background-color", "rgb(0, 0, 128)");
});

for (const theme of ["light", "dark"] as const) {
  test(`takes the colour and the ${theme} logo of the account`, async ({
    page,
  }) => {
    // The setting counts, not the system.
    await page.emulateMedia({ colorScheme: theme === "dark" ? "light" : "dark" });
    const logo = (width: number) =>
      `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='80'/>`;
    const logos = { light: logo(240), dark: logo(200) };
    await openCustomerPage(page, {
      settings: { theme },
      agent: {
        actionColor: "#047857",
        logoUrl: logos.light,
        logoDarkUrl: logos.dark,
      },
    });
    await expect(launcher(page)).toHaveCSS("background-color", "rgb(4, 120, 87)");

    await launcher(page).click();
    for (const [name, url] of Object.entries(logos)) {
      await expect(page.locator(`img[src="${url}"]`)).toBeVisible({
        visible: name === theme,
      });
    }
  });
}

test("leaves the page alone in a browser that is too old", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.addInitScript(() => {
    CSSStyleSheet.prototype.replaceSync = undefined as never;
  });
  const message = page.waitForEvent("console");
  await openCustomerPage(page);

  expect((await message).text()).toContain(
    "HermineChat: the widget could not start.",
  );
  await expect(page.locator("#hermine-chat-container")).toHaveCount(0);
  expect(errors).toEqual([]);
});
