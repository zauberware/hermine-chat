import { expect, test, type Page } from "@playwright/test";
import { hostileCss, openCustomerPage, PAGE, WIDGET } from "./customerPage";

const launcher = (page: Page) => page.getByRole("button", { name: "Chat" });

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

const settle = async (page: Page) => {
  await launcher(page).focus();
  await page
    .locator(".widget-root")
    .evaluate((root) =>
      Promise.all(
        root.getAnimations({ subtree: true }).map(({ finished }) => finished),
      ),
    );
};

test("looks the same on a hostile page as without a shadow root", async ({
  page,
}) => {
  // In the centre it is moved, with the focus it has a ring: both need Tailwind's initial values.
  await openCustomerPage(page, {
    css: hostileCss,
    settings: { location: "center" },
  });
  await expect(launcher(page)).toBeVisible();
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
  await page.unrouteAll();
  await page.goto("about:blank");
  await page.setContent(
    `<!doctype html><style>${css.join("\n")}</style>${html}`,
  );
  await settle(page);

  expect(actual).toEqual(await readStyles(page));
});

test("is one file and runs under a strict content security policy", async ({
  page,
}) => {
  const violations: string[] = [];
  await page.exposeFunction("reportViolation", (directive: string) =>
    violations.push(directive),
  );
  await page.addInitScript(() => {
    const { reportViolation } = window as never as {
      reportViolation(directive: string): void;
    };
    document.addEventListener("securitypolicyviolation", (event) =>
      reportViolation(event.effectiveDirective),
    );
  });

  const requests = await openCustomerPage(page, {
    policy: `default-src 'none'; style-src 'self'; img-src data:; script-src 'nonce-embed' ${WIDGET}`,
  });

  await expect(launcher(page)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => [...document.fonts].map(({ status }) => status)),
    )
    .toEqual(["loaded", "loaded"]);
  expect(violations).toEqual([]);
  expect(requests).toEqual([PAGE, `${PAGE}page.css`, WIDGET]);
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
  const { width, height } = page.viewportSize()!;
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
  expect(height - box!.y - box!.height).toBeCloseTo(30);
  expect(width - box!.x - box!.width).toBeCloseTo(width / 10);
});

test("takes a spacing without a unit for px, as version 1 did", async ({
  page,
}) => {
  await openCustomerPage(page, {
    settings: { spacingBottom: 30, spacingRight: 40 },
  });
  await expect(launcher(page)).toHaveCSS("margin-bottom", "30px");
  await expect(launcher(page)).toHaveCSS("margin-right", "40px");
});

test("does not take its place from a variable of the page", async ({
  page,
}) => {
  await openCustomerPage(page, {
    css: ":root { --hermine-spacing-right: 300px; --hermine-spacing-bottom: 200px }",
  });
  await expect(launcher(page)).toHaveCSS("margin-right", "24px");
  await expect(launcher(page)).toHaveCSS("margin-bottom", "24px");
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

test("sits in the middle of the edge with location center", async ({
  page,
}) => {
  await openCustomerPage(page, { settings: { location: "center" } });
  const box = await launcher(page).boundingBox();
  expect(box!.y + box!.height / 2).toBeCloseTo(page.viewportSize()!.height / 2);
});

for (const location of ["bottom", "center"] as const) {
  test(`stays in the corner of a phone as in version 1, ${location}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await openCustomerPage(page, {
      settings: { location, spacingBottom: "120px", spacingRight: "200px" },
    });
    const box = await launcher(page).boundingBox();
    expect(375 - box!.x - box!.width).toBeCloseTo(10);
    expect(700 - box!.y - box!.height).toBeCloseTo(10);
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
  [
    "a short hex value",
    { buttonBackgroundColor: "#e20" },
    "rgb(238, 34, 0)",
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
    settings: { buttonBackgroundColor: "#ff0000" },
  });
  await expect(launcher(page)).toHaveCSS("color", ink);
  await launcher(page).hover();
  await expect(launcher(page)).toHaveCSS(
    "background-color",
    "rgb(255, 51, 51)",
  );
});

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
