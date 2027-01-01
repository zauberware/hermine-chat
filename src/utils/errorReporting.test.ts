import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/browser";
import { loadConversation } from "../api";
import { captureMessage, startErrorReporting } from "./errorReporting";

const WIDGET =
  "https://cdn.zauberware.com/hermine-chat/current/esm/index.js:1:200";
const HOST = "https://www.example.com/app.js:10:5";

const errorFrom = (message: string, ...frames: string[]) => {
  const error = new TypeError(message);
  error.stack = [
    `TypeError: ${message}`,
    ...frames.map((frame) => `    at call (${frame})`),
  ].join("\n");
  return error;
};

const callApi = () => loadConversation("1", "https://hermine.example", {});

const throwOnPage = (error: unknown) =>
  window.dispatchEvent(new ErrorEvent("error", { error }));

const rejectOnPage = (reason: unknown) =>
  window.dispatchEvent(
    Object.assign(new Event("unhandledrejection"), { reason })
  );

describe("error reporting", () => {
  const fetchMock = vi.fn((..._args: any[]) =>
    Promise.resolve({ status: 200, headers: { get: () => null } })
  );

  const reports = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The API calls of the widget go through the same mock.
    return fetchMock.mock.calls
      .filter(([url]) => String(url).includes("sentry.zauberware.com"))
      .map(([, request]) => String(request.body));
  };

  beforeAll(() => {
    (window as any).fetch = fetchMock;
    // Half of the errors are sampled out, keep all of them here.
    vi.spyOn(Math, "random").mockReturnValue(0);
    startErrorReporting();
    // A page may mount the widget more than once.
    startErrorReporting();
  });

  beforeEach(() => fetchMock.mockClear());

  it("does not report errors of the host page", async () => {
    throwOnPage(errorFrom("host error", HOST));
    rejectOnPage(errorFrom("host rejection", HOST));
    // No stack at all, and an error that only names the widget in its text.
    throwOnPage(errorFrom("no stack"));
    throwOnPage(errorFrom(`Unable to fetch ${WIDGET}`, HOST));
    throwOnPage(errorFrom(`Not loaded\n(${WIDGET.split(":1:")[0]})`, HOST));
    rejectOnPage("a string");
    rejectOnPage(undefined);

    expect(await reports()).toEqual([]);
  });

  it("reports an uncaught error of the widget once", async () => {
    throwOnPage(errorFrom("widget error", WIDGET));

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("widget error");
    expect(sent[0]).toContain('"handled":false');
  });

  it("reports a rejected request the widget made through the page's fetch", async () => {
    rejectOnPage(errorFrom("Failed to fetch", HOST, WIDGET));

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Failed to fetch");
  });

  it("reports a failed API call of the widget once, also without a stack", async () => {
    const error = errorFrom("Load failed");
    fetchMock.mockReturnValueOnce(Promise.reject(error));
    await expect(callApi()).rejects.toBe(error);
    rejectOnPage(error);

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Load failed");
  });

  it("does not send the content of an object the page rejects with", async () => {
    // A wrapper of the page around `fetch` can reject with anything.
    const reason = { config: { body: "message of the visitor" } };
    fetchMock.mockReturnValueOnce(Promise.reject(reason));
    await expect(callApi()).rejects.toBe(reason);

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("message of the visitor");
  });

  it("does not send addresses and ids in the text of an error", async () => {
    const id = "a585678e-0000-4000-8000-fdca6a1c91c9";
    const path = `/chat/conversations/${id}`;
    const error = errorFrom(
      `GET https://user:password@hermine.ai${path} failed (${path})`
    );
    // Sentry's parser takes a further line of the text for a line of the stack.
    error.stack = `TypeError: failed\n${id} at https://user:password@hermine.ai${path} failed\n    at call (${HOST})`;
    fetchMock.mockReturnValueOnce(Promise.reject(error));
    await expect(callApi()).rejects.toBe(error);

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("GET [url] failed (/chat/conversations/[id])");
    expect(sent[0]).not.toContain(id);
    expect(sent[0]).not.toContain("password");
    expect(sent[0]).toContain("https://www.example.com/app.js");
  });

  it("does not quote an answer or a message that is not valid JSON", async () => {
    // Chromium quotes the text it cannot parse, also in the stack.
    const quote = `Unexpected token v, ..."{"result":visitor sa"... is not valid JSON`;
    const quoting = (...frames: string[]) =>
      Object.assign(new SyntaxError(quote), {
        stack: errorFrom(quote, ...frames).stack,
      });
    const unreadable = quoting(WIDGET);
    fetchMock.mockResolvedValueOnce({
      status: 200,
      headers: { get: () => null },
      json: () => Promise.reject(unreadable),
    } as any);
    await expect(callApi()).rejects.toBe(unreadable);
    // The page sees the same error again, nobody in the widget catches it.
    rejectOnPage(unreadable);
    // Messages of the websocket are parsed outside of our API calls.
    throwOnPage(quoting(WIDGET, WIDGET));

    const sent = await reports();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("Could not read the response as JSON");
    expect(sent[1]).toContain("Could not read JSON");
    expect(sent.join()).not.toContain("visitor sa");
  });

  it("reports messages the widget sends on purpose", async () => {
    captureMessage("Could not load conversation");

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Could not load conversation");
  });

  it("names the source map of the widget", async () => {
    (window as any)._sentryDebugIds = {
      [errorFrom("", HOST).stack as string]: "host-id",
      [errorFrom("", WIDGET).stack as string]: "widget-id",
    };
    throwOnPage(errorFrom("error with a source map", HOST, WIDGET));

    const [sent] = await reports();
    expect(sent).toContain('"debug_id":"widget-id"');
    expect(sent).not.toContain("host-id");
  });

  it("does not send the query string of the page", async () => {
    window.history.replaceState({}, "", "/shop?token=secret");
    // An inline script of the page wraps `fetch`.
    const inline = `${window.location.href}:20:5`;
    throwOnPage(errorFrom("with a query string", inline, WIDGET));

    const [sent] = await reports();
    expect(sent).toContain("/shop");
    expect(sent).not.toContain("secret");
  });

  it("adds no error of its own to the page", async () => {
    const onError = vi.fn();
    window.addEventListener("error", onError);
    // Sentry's parser throws on a stack that only has a frame of its wrapper.
    const error = errorFrom("wrapped host error");
    error.stack = `TypeError: wrapped host error\n    at sentryWrapped (${HOST})`;
    throwOnPage(error);
    window.removeEventListener("error", onError);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(await reports()).toEqual([]);
  });

  describe("on a page with a Sentry of its own", () => {
    const hostEvents = vi.fn((_event: Sentry.Event) => null);

    beforeAll(() => {
      Sentry.init({ dsn: "https://key@host.example/1", beforeSend: hostEvents });
      Sentry.setUser({ email: "visitor@example.com" });
      Sentry.setTag("shop", "host-tag");
    });

    it("keeps the data of the page out of the widget's reports", async () => {
      captureMessage("next to another Sentry");

      const [sent] = await reports();
      expect(sent).toContain("next to another Sentry");
      expect(sent).not.toMatch(/visitor@example\.com|host-tag/);
    });

    it("lets both sides report their errors", async () => {
      const hostError = errorFrom("host error next to the widget", HOST);
      const widgetError = errorFrom("widget error next to the host", WIDGET);
      throwOnPage(hostError);
      Sentry.captureException(hostError);
      Sentry.captureException(widgetError);
      throwOnPage(widgetError);

      const sent = await reports();
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain("widget error next to the host");
      expect(hostEvents).toHaveBeenCalledTimes(2);
    });
  });
});
