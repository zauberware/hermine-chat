import { expect, test, type Page } from "@playwright/test";

/** Every resolved style of every element of the widget, --tw-* helpers left out. */
function readStyles(page: Page) {
  return page.locator(".widget-root").evaluate((root) =>
    [root, ...root.querySelectorAll("*")].flatMap((element, index) =>
      ["", "::before"].map((pseudo) => {
        const computed = getComputedStyle(element, pseudo || null);
        const styles: Record<string, string> = {};
        for (const name of computed) {
          if (!name.startsWith("--")) styles[name] = computed.getPropertyValue(name);
        }
        const label = element.getAttribute("data-testid") ?? element.tagName.toLowerCase();
        return { element: `${index} ${label}${pseudo}`, styles };
      }),
    ),
  );
}

type Styles = Awaited<ReturnType<typeof readStyles>>;

function differences(actual: Styles, expected: Styles) {
  expect(actual.map(({ element }) => element)).toEqual(expected.map(({ element }) => element));
  return actual.flatMap(({ element, styles }, index) =>
    Object.keys(styles)
      .filter((name) => styles[name] !== expected[index].styles[name])
      .map((name) => `${element} ${name}: ${styles[name]} | ${expected[index].styles[name]}`),
  );
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId("panel")).toBeVisible();
  await page.evaluate(() => document.fonts.load("16px 'Plus Jakarta Sans Variable'"));
  await page.evaluate(() => document.fonts.load("16px 'Onest Variable'"));
  await page.evaluate(() => document.fonts.ready);
}

async function openDialog(page: Page, kind: "Radix-Dialog" | "Browser-Dialog" = "Radix-Dialog") {
  await page.getByRole("button", { name: "Datenschutz" }).click();
  await page.getByRole("menuitem", { name: `Löschen mit ${kind}` }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
}

/** Text of the focused element, looked up inside the shadow root. */
function focusedText(page: Page) {
  return page.evaluate(() => document.activeElement?.shadowRoot?.activeElement?.textContent?.trim());
}

/** Closed, with the menu open and with the dialog open, each after its animation. */
async function readAllStates(page: Page) {
  const settle = async () => {
    await page.mouse.move(0, 0);
    await page.locator(".widget-root").evaluate((root) =>
      Promise.all(root.getAnimations({ subtree: true }).map((animation) => animation.finished)),
    );
  };
  await settle();
  const closed = await readStyles(page);
  await page.getByRole("button", { name: "Datenschutz" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await settle();
  const menu = await readStyles(page);
  await page.getByRole("menuitem", { name: "Löschen mit Radix-Dialog" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await settle();
  return { closed, menu, dialog: await readStyles(page) };
}

for (const theme of ["light", "dark"]) {
  test(`looks the same on a hostile page as without shadow DOM, ${theme}`, async ({ page }) => {
    await open(page, `/reference.html?theme=${theme}`);
    const expected = await readAllStates(page);
    await open(page, `/index.html?theme=${theme}`);
    const actual = await readAllStates(page);
    for (const state of ["closed", "menu", "dialog"] as const) {
      expect.soft(differences(actual[state], expected[state]), state).toEqual([]);
    }
  });
}

test("loses borders, shadows, gradients and moves without the initial values", async ({ page }) => {
  await open(page, "/reference.html");
  const expected = await readStyles(page);
  await open(page, "/index.html?initialValues=off");
  const lost = differences(await readStyles(page), expected).join("\n");
  for (const property of ["border-top-width", "box-shadow", "background-image", "translate"]) {
    expect(lost).toContain(` ${property}: `);
  }
});

test("starts the dialog animation from the same frame as without shadow DOM", async ({ page }) => {
  const firstFrame = async (path: string) => {
    await open(page, path);
    await page.locator("#hermine-chat-container").evaluate((host) => {
      const paused = new CSSStyleSheet();
      paused.replaceSync("* { animation-play-state: paused !important }");
      (host.shadowRoot ?? document).adoptedStyleSheets.push(paused);
    });
    await openDialog(page);
    return page.getByRole("alertdialog").evaluate((dialog) => {
      const { opacity, transform, filter } = getComputedStyle(dialog);
      return { opacity, transform, filter };
    });
  };
  const expected = await firstFrame("/reference.html");
  expect(expected.opacity).toBe("0");
  expect(expected.transform).toContain("0.95");
  expect(await firstFrame("/index.html")).toEqual(expected);
});

test("keeps menu, dialog and tooltip in the shadow root", async ({ page }) => {
  await open(page, "/index.html");
  const inShadowRoot = (element: Element) => element.getRootNode() instanceof ShadowRoot;

  await page.getByRole("button", { name: "Hinweis" }).hover();
  const tooltip = page.locator("[data-side]", { hasText: "Antworten kommen von einer KI" });
  await expect(tooltip).toBeVisible();
  expect(await tooltip.evaluate(inShadowRoot)).toBe(true);

  const trigger = page.getByRole("button", { name: "Datenschutz" });
  await trigger.click();
  const menu = page.getByRole("menu");
  expect(await menu.evaluate(inShadowRoot)).toBe(true);
  await expect(async () => {
    const [menuBox, triggerBox] = [await menu.boundingBox(), await trigger.boundingBox()];
    expect(Math.abs(menuBox!.x - triggerBox!.x)).toBeLessThan(2);
    expect(Math.abs(menuBox!.y + menuBox!.height + 4 - triggerBox!.y)).toBeLessThan(2);
  }).toPass();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  await openDialog(page);
  expect(await page.getByRole("alertdialog").evaluate(inShadowRoot)).toBe(true);
});

test("works the menu with the keyboard and gives the focus back", async ({ page }) => {
  await open(page, "/index.html");
  await page.getByRole("button", { name: "Datenschutz" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => focusedText(page)).toBe("Chat-Kennung kopieren");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => focusedText(page)).toBe("Löschen mit Radix-Dialog");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect.poll(() => focusedText(page)).toBe("Datenschutz");
});

test("closes the menu on a click into the page and into the widget", async ({ page }) => {
  await open(page, "/index.html");
  const trigger = page.getByRole("button", { name: "Datenschutz" });
  const menu = page.getByRole("menu");
  for (const outside of [page.locator("h1"), page.getByRole("status")]) {
    await trigger.click();
    await expect(menu).toBeVisible();
    await outside.click();
    await expect(menu).toHaveCount(0);
  }
});

test("keeps the focus in the dialog", async ({ page }) => {
  await open(page, "/index.html");
  await openDialog(page);
  await expect.poll(() => focusedText(page)).toBe("Abbrechen");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedText(page)).toBe("Endgültig löschen");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedText(page)).toBe("Abbrechen");
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => focusedText(page)).toBe("Endgültig löschen");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect.poll(() => focusedText(page)).toBe("Datenschutz");
});

test("scrolls a list inside the dialog", async ({ page }) => {
  await open(page, "/index.html");
  await openDialog(page);
  await page.getByTestId("dialog-list").hover();
  await page.mouse.wheel(0, 60);
  await expect
    .poll(() => page.getByTestId("dialog-list").evaluate((list) => list.scrollTop))
    .toBeGreaterThan(0);
});

/** Opens the page and collects what its content security policy refuses. */
async function openAndWatchPolicy(page: Page) {
  const violations: string[] = [];
  await page.exposeFunction("reportViolation", (directive: string) => violations.push(directive));
  await page.addInitScript(() => {
    const { reportViolation } = window as never as { reportViolation(directive: string): void };
    document.addEventListener("securitypolicyviolation", (event) => reportViolation(event.effectiveDirective));
  });
  await open(page, "/index.html");
  return violations;
}

function readHostPage(page: Page) {
  return page.evaluate(() => ({
    styleTags: document.querySelectorAll("style").length,
    children: [...document.body.children].map((child) => (child.cloneNode() as Element).outerHTML),
    scrollLocked: document.body.hasAttribute("data-scroll-locked"),
    pointerEvents: document.body.style.pointerEvents,
  }));
}

test("Radix dialog changes the host page while it is open and cleans up", async ({ page }) => {
  const violations = await openAndWatchPolicy(page);
  const before = await readHostPage(page);
  expect(violations).toEqual([]);

  await openDialog(page);
  const during = await readHostPage(page);
  expect(during.styleTags).toBe(1);
  expect(during.scrollLocked).toBe(true);
  expect(during.pointerEvents).toBe("none");
  expect(during.children.join()).toContain("data-radix-focus-guard");
  expect(during.children.find((child) => child.startsWith("<h1"))).toContain('aria-hidden="true"');
  await expect.poll(() => violations).toContain("style-src-elem");

  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect.poll(() => readHostPage(page)).toEqual(before);
});

test("browser dialog leaves the host page alone", async ({ page }) => {
  const violations = await openAndWatchPolicy(page);
  const before = await readHostPage(page);
  await openDialog(page, "Browser-Dialog");
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(await readHostPage(page)).toEqual(before);
  expect(violations).toEqual([]);

  for (let press = 0; press < 5; press++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    expect(["hermine-chat-container", "BODY"]).toContain(focused);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect.poll(() => focusedText(page)).toBe("Datenschutz");
});
