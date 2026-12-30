import {
  BrowserClient,
  Scope,
  dedupeIntegration,
  defaultStackParser,
  httpContextIntegration,
  inboundFiltersIntegration,
  linkedErrorsIntegration,
  makeFetchTransport,
} from "@sentry/browser";
import packageJson from "../../package.json";

// The widget runs inside pages we do not own. `Sentry.init()` would attach to
// the whole page: its errors, requests, clicks and, if it has a Sentry of its
// own, that one too. So the widget keeps a client to itself and reports only
// what its own file caused.
const WIDGET_FILE = /^https:\/\/cdn\.zauberware\.com\/hermine-chat\//;

const scope = new Scope();

const isFromWidget = (error: unknown) =>
  error instanceof Error &&
  defaultStackParser(error.stack ?? "").some(({ filename }) =>
    WIDGET_FILE.test(filename ?? "")
  );

// Checked before Sentry sees the error: capturing marks the error object, and
// a Sentry of the page would then skip it as already reported.
const reportUncaught = (type: string, error: unknown) => {
  if (!isFromWidget(error)) return;
  scope.captureException(error, { mechanism: { type, handled: false } });
};

export const startErrorReporting = () => {
  if (scope.getClient()) return;

  const client = new BrowserClient({
    dsn: "https://0792746c0b33b1c795864f17e7fefa45@sentry.zauberware.com/32",
    release: packageJson.version,
    sampleRate: 0.5,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    integrations: [
      inboundFiltersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      httpContextIntegration(),
    ],
  });
  scope.setClient(client);
  client.init();

  window.addEventListener("error", ({ error }) =>
    reportUncaught("onerror", error)
  );
  window.addEventListener("unhandledrejection", ({ reason }) =>
    reportUncaught("onunhandledrejection", reason)
  );
};

// Browsers often give no stack for a failed request or an unreadable answer, so
// the listeners above cannot tell whose error it is. What the widget waits for
// itself goes through here. An error reported here is not reported twice.
export const reported = async <T>(promise: Promise<T>): Promise<T> => {
  try {
    return await promise;
  } catch (error) {
    scope.captureException(error, {
      mechanism: { type: "api", handled: false },
    });
    throw error;
  }
};

export const captureMessage = (message: string) => scope.captureMessage(message);
