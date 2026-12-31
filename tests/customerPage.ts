import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { ISettings } from "../src/settings";

export const PAGE = "https://www.customer.example/";
export const WIDGET =
  "https://cdn.zauberware.com/hermine-chat/current/esm/index.js";

const file = (path: string) => readFileSync(new URL(path, import.meta.url));

type Options = {
  settings?: Partial<ISettings>;
  css?: string;
  /** Without any `'unsafe-inline'`, data: or blob:, stricter than most pages. */
  policy?: string;
};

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

  await page.route("**/*", (route) => {
    const url = route.request().url();
    requests.push(url);
    if (url === WIDGET) {
      return route.fulfill({
        body: file("../dist/esm/index.js"),
        contentType: "text/javascript",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }
    if (url === `${PAGE}page.css`) {
      return route.fulfill({
        body: options.css ?? "",
        contentType: "text/css",
      });
    }
    if (url !== PAGE) return route.abort();
    return route.fulfill({
      contentType: "text/html",
      headers: options.policy
        ? { "Content-Security-Policy": options.policy }
        : {},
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

export const hostileCss = file("./hostile.css").toString();
