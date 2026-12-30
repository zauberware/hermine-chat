import * as Sentry from "@sentry/browser";
import { captureMessage, reported, startErrorReporting } from "./errorReporting";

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

const throwOnPage = (error: unknown) =>
  window.dispatchEvent(new ErrorEvent("error", { error }));

const rejectOnPage = (reason: unknown) =>
  window.dispatchEvent(
    Object.assign(new Event("unhandledrejection"), { reason })
  );

describe("error reporting", () => {
  const fetchMock = jest.fn((..._args: any[]) =>
    Promise.resolve({ status: 200, headers: { get: () => null } })
  );

  const reports = async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return fetchMock.mock.calls.map(([, request]) => String(request.body));
  };

  beforeAll(() => {
    (window as any).fetch = fetchMock;
    // Half of the errors are sampled out, keep all of them here.
    jest.spyOn(Math, "random").mockReturnValue(0);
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

  it("reports a failed request of the widget once, with or without a stack", async () => {
    for (const error of [errorFrom("Load failed"), errorFrom("failed", WIDGET)]) {
      fetchMock.mockClear();
      await expect(reported(Promise.reject(error))).rejects.toBe(error);
      rejectOnPage(error);
      expect(await reports()).toHaveLength(1);
    }
  });

  it("reports messages the widget sends on purpose", async () => {
    captureMessage("Could not load conversation");

    const sent = await reports();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Could not load conversation");
  });

  it("leaves the Sentry of the host page alone", async () => {
    const hostError = errorFrom("host error", HOST);
    throwOnPage(hostError);
    const captured = jest.fn(() => null);
    Sentry.init({ dsn: "https://key@host.example/1", beforeSend: captured });
    Sentry.captureException(hostError);
    captureMessage("from the widget");

    expect(await reports()).toHaveLength(1);
    expect(captured).toHaveBeenCalledTimes(1);
  });
});
