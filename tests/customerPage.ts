import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import type { IAgent } from "../src/api";
import type { ISettings } from "../src/settings";

export const PAGE = "https://www.customer.example/";
export const WIDGET =
  "https://cdn.zauberware.com/hermine-chat/current/esm/index.js";
export const HERMINE = "https://app.hermine.ai";
export const IMAGE = `${HERMINE}/agent.svg`;

/** The policy of a customer's page, read on 2026-12-31, without the hosts of other services. */
export const customerPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "child-src 'self' blob:",
  `connect-src 'self' https://app.hermine.ai ${WIDGET} https://sentry.zauberware.com wss:`,
  "font-src 'self' data:",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "frame-src 'self'",
  "img-src 'self' data: https://app.hermine.ai",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  `script-src-elem 'self' 'unsafe-inline' ${WIDGET}`,
  "script-src-attr 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
].join("; ");

const file = (path: string) => readFileSync(new URL(path, import.meta.url));

export const cors = { "Access-Control-Allow-Origin": "*" };

type Options = {
  settings?: Partial<ISettings>;
  /** Fields of the agent that are not as in `agent`. */
  agent?: Partial<IAgent>;
  css?: string;
  policy?: string;
  permissions?: string;
};

/** What the widget asks hermine.ai for before there is a chat. */
export const agent = {
  prompts: ["Wann hat das Rathaus geöffnet?", null],
  imageUrl: IMAGE,
  agentName: "Bürgerservice",
  subtitle: "Fragen zum Rathaus",
  welcomeMessage: "Willkommen im **Rathaus**.",
  privacyDisclaimer:
    "Es antwortet eine **KI**. [Mehr dazu](https://rathaus.example/datenschutz)",
};

/** With everything an answer can look like. */
export const conversation = {
  messages: [
    {
      id: "welcome",
      message_type: "ai",
      result:
        "Willkommen im **Rathaus**:\n\n- [Termine](https://rathaus.example)\n- `Formulare`\n\n| Tag | Zeit |\n|---|---|\n| Mo | 8 bis 12 |",
      is_finished: true,
      has_errors: false,
    },
  ],
};

/** Answers for our hosts: the built widget, a conversation and an image. Refuses what the page has no route for. */
async function answerForHermine(
  context: BrowserContext,
  agentFields?: Partial<IAgent>,
) {
  await context.route("**/*", (route) => route.abort());
  // Open, but silent.
  await context.routeWebSocket(/.*/, () => {});
  await context.route(WIDGET, (route) =>
    route.fulfill({
      body: file("../dist/esm/index.js"),
      contentType: "text/javascript",
      headers: cors,
    }),
  );
  for (const [path, body] of [
    ["/chat/agent", { ...agent, ...agentFields }],
    ["/c/*/*/new", { conversation_id: "1", ownership_token: "token" }],
    ["/chat/conversations/*", conversation],
  ] as const) {
    await context.route(`${HERMINE}${path}`, (route) =>
      route.fulfill({
        json: body,
        headers: cors,
      }),
    );
  }
  await context.route(IMAGE, (route) =>
    route.fulfill({
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20"/></svg>',
      contentType: "image/svg+xml",
    }),
  );
}

/**
 * Opens a real page that embeds the widget, with the built file in place of the one
 * on the CDN. Only reads: nothing but GET requests to the page's own host leave the test,
 * and what that host redirects to.
 */
export async function openRealPage(page: Page, address: string) {
  await page.routeWebSocket(/.*/, (socket) => socket.close());
  await answerForHermine(page.context());
  const { origin } = new URL(address);
  await page.route("**/*", (route) => {
    const request = route.request();
    return new URL(request.url()).origin === origin && request.method() === "GET"
      ? route.continue()
      : route.fallback();
  });
  await page.goto(address);
  // The page would be there, but without its styles and scripts.
  if (new URL(page.url()).origin !== origin) {
    throw new Error(`Redirected, use the address ${page.url()}`);
  }
}

/**
 * Opens a page that embeds the built widget the way the embed code does.
 * Nothing leaves the test. Returns the addresses the browser asked for.
 */
export async function openCustomerPage(page: Page, options: Options = {}) {
  const requests: string[] = [];
  const settings = {
    accountId: "account",
    agentSlug: "agent",
    ...options.settings,
  };

  await answerForHermine(page.context(), options.agent);
  await page.route("**/*", (route) => {
    const url = route.request().url();
    requests.push(url);
    if (url === `${PAGE}page.css`) {
      return route.fulfill({
        body: options.css ?? "",
        contentType: "text/css",
      });
    }
    if (url !== PAGE) return route.fallback();
    return route.fulfill({
      contentType: "text/html",
      headers: {
        ...(options.policy && { "Content-Security-Policy": options.policy }),
        ...(options.permissions && { "Permissions-Policy": options.permissions }),
      },
      body: `<!doctype html>
        <html lang="de">
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width">
            <title>Seite einer Kundin</title>
            <link rel="icon" href="data:,">
            <link rel="stylesheet" href="page.css">
          </head>
          <body>
            <h1>Seite einer Kundin</h1>
            <script nonce="embed">
              (async function () {
                const Hermine = await import("${WIDGET}");
                Hermine.HermineChat(${JSON.stringify(settings)});
              })();
            </script>
          </body>
        </html>`,
    });
  });

  await page.goto(PAGE);
  return requests;
}

/** By its state, because a real page gives the button a name of its own. It comes after the chat. */
export const launcher = (page: Page) =>
  page.locator(".widget-root button[aria-expanded]").last();
export const chat = (page: Page) => page.locator(".widget-root").getByRole("dialog");
/** The messages. What is new in them is also in a line next to it, for screen readers. */
export const log = (page: Page) => chat(page).getByRole("log");

/** Waits for the end of the transitions. An animation such as the spinner has none. */
export const settle = (page: Page) =>
  page.locator(".widget-root").evaluate((root) =>
    Promise.all(
      root
        .getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSTransition)
        // One that is cancelled is over too.
        .map(({ finished }) => finished.catch(() => {})),
    ),
  );

/** Runs axe over the widget as it is, with the rules of WCAG 2.1 A and AA. */
export const expectNoViolations = async (page: Page, state: string) => {
  // In between, a colour is neither the one nor the other.
  await settle(page);
  const { violations } = await new AxeBuilder({ page })
    .include("#hermine-chat-container")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const found = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ html, failureSummary }) => `${id}: ${html} ${failureSummary}`),
  );
  expect.soft(found, state).toEqual([]);
};

/** Opens the chat and agrees to the privacy notice. */
export const openAndAccept = async (page: Page) => {
  // Not with the pointer, a real page can cover the button with a cookie banner.
  await launcher(page).evaluate((button: HTMLElement) => button.click());
  await chat(page)
    .getByRole("button", { name: /^(Akzeptieren|Accept)/ })
    .evaluate((button: HTMLElement) => button.click());
  await expect(chat(page).getByRole("textbox")).toBeVisible();
};

export const hostileCss = file("./hostile.css").toString();

/** The fonts of src/styles/fonts.ts for a page without the widget. Without them the field has another width. */
export const fontFaces = [
  ["Hermine Onest", "onest"],
  ["Hermine Plus Jakarta Sans", "plus-jakarta-sans"],
]
  .map(([family, name]) => {
    const font = file(
      `../node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`,
    ).toString("base64");
    return `@font-face { font-family: "${family}"; font-weight: 300 700; src: url(data:font/woff2;base64,${font}) }`;
  })
  .join("\n");
