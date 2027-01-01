import {
  BrowserClient,
  defaultStackParser,
  makeFetchTransport,
} from "@sentry/browser";
import type { Event } from "@sentry/browser";
import { uuid4 } from "@sentry/utils";
import { version } from "../../package.json";

// The widget runs inside pages we do not own. `Sentry.init()` and even a scope
// of our own share state with a Sentry on the page: its user and tags would end
// up in our reports, and each side could swallow the errors of the other. So
// the SDK only builds and sends events here, without its capture functions.
const WIDGET_FILE = /^https:\/\/cdn\.zauberware\.com\/hermine-chat\//;
const SAMPLE_RATE = 0.5;
const URLS = /\b\w+:\/\/\S+/gi;
const UUIDS = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/gi;

// `error.stack` can begin with the text of the error, and Sentry's parser takes
// lines of a longer text for frames. Only a frame ends with line and column.
const stackParser: typeof defaultStackParser = (stack, skipFirst) =>
  defaultStackParser(
    stack
      .split("\n")
      .slice(skipFirst)
      .filter((line) => /:\d+:\d+\)?$/.test(line))
      .join("\n")
  );

let client: BrowserClient | undefined;
const seen = new Set<string>();

// Sends each distinct error or message once per page view.
const send = (key: string, event: Event) => {
  if (!client || seen.has(key)) return;
  seen.add(key);
  if (Math.random() >= SAMPLE_RATE) return;

  client.sendEvent({
    ...event,
    event_id: uuid4(),
    timestamp: Date.now() / 1000,
    platform: "javascript",
    environment: "production",
    release: version,
    request: {
      // Without the query string, it can hold personal data of the visitor.
      url: window.location.origin + window.location.pathname,
      headers: { "User-Agent": window.navigator.userAgent },
    },
  });
};

// Sentry finds the source map of our bundle through the id that its rollup
// plugin leaves on the window when the bundle loads.
const sourceMaps = (event: Event) => {
  const debugIds: Record<string, string> =
    (window as any)._sentryDebugIds ?? {};
  const files = event.exception?.values
    ?.flatMap(({ stacktrace }) => stacktrace?.frames ?? [])
    .map(({ filename }) => filename ?? "")
    .filter((file) => WIDGET_FILE.test(file));

  return Array.from(new Set(files)).flatMap((file) => {
    const loadedFrom = Object.keys(debugIds).find((stack) =>
      stack.includes(file)
    );
    return loadedFrom
      ? {
          type: "sourcemap" as const,
          code_file: file,
          debug_id: debugIds[loadedFrom],
        }
      : [];
  });
};

const captureException = (reason: unknown, type: string, text?: string) => {
  // A wrapper of the page around `fetch` can reject with any object. The SDK
  // would send its content, which can hold the message of the visitor.
  const error =
    reason instanceof Error ? reason : new Error("Rejected without an error");
  // A parser quotes what it cannot read, which can be a part of the chat.
  const fixedText =
    text ?? (error instanceof SyntaxError ? "Could not read JSON" : undefined);

  client?.eventFromException(error).then((event) => {
    event.exception?.values?.forEach((value) => {
      value.mechanism = { type, handled: false };
      // The text can name the request, and with it the visitor's conversation.
      value.value = String(fixedText ?? value.value ?? "")
        .replace(URLS, "[url]")
        .replace(UUIDS, "[id]");
      value.stacktrace?.frames?.forEach((frame) => {
        // For an inline script of the page this is the address of the page.
        frame.filename = frame.filename?.split(/[?#]/)[0];
      });
    });
    event.debug_meta = { images: sourceMaps(event) };
    send(`${error}\n${error.stack}`, event);
  });
};

/** For an error while React renders. No listener below sees it. */
export const captureCrash = (error: unknown) => captureException(error, "render");

export const captureMessage = (message: string) =>
  send(message, { message, level: "info" });

const isFromWidget = (error: unknown) => {
  if (!(error instanceof Error)) return false;
  try {
    return stackParser(error.stack ?? "").some(({ filename }) =>
      WIDGET_FILE.test(filename ?? "")
    );
  } catch {
    // The parser throws on a stack that only has a frame of a Sentry wrapper.
    return false;
  }
};

// Browsers often give no stack for a failed request or an unreadable answer, so
// the listeners below cannot tell whose error it is. What the widget waits for
// itself goes through here. `text` replaces the text of the error.
export const reported = async <T>(
  promise: Promise<T>,
  text?: string
): Promise<T> => {
  try {
    return await promise;
  } catch (error) {
    // The widget has given it up itself.
    if ((error as Error | undefined)?.name !== "AbortError") {
      captureException(error, "api", text);
    }
    throw error;
  }
};

export const startErrorReporting = () => {
  if (client) return;

  client = new BrowserClient({
    dsn: "https://0792746c0b33b1c795864f17e7fefa45@sentry.zauberware.com/32",
    transport: makeFetchTransport,
    stackParser,
    integrations: [],
  });

  window.addEventListener("error", ({ error }) => {
    if (isFromWidget(error)) captureException(error, "onerror");
  });
  window.addEventListener("unhandledrejection", ({ reason }) => {
    if (isFromWidget(reason)) captureException(reason, "onunhandledrejection");
  });
};
