import React from "react";
import { act, render } from "@testing-library/react";
import SettingsContextProvider, { SettingsProps, useSettings } from "./index";
import { startErrorReporting } from "../utils/errorReporting";

const CONVERSATION_ID = "a585678e-0000-4000-8000-fdca6a1c91c9";

it("reports a conversation that could not be loaded without its id", async () => {
  const fetchMock = jest.fn((..._args: any[]) =>
    Promise.resolve({ ok: false, status: 500, headers: { get: () => null } })
  );
  (window as any).fetch = fetchMock;
  // jsdom has no Headers, this class has the methods the widget calls.
  (window as any).Headers = URLSearchParams;
  jest.spyOn(Math, "random").mockReturnValue(0);
  jest.spyOn(console, "debug").mockImplementation();
  jest.spyOn(console, "error").mockImplementation();
  localStorage.setItem(
    "hermine_conversation_ids",
    JSON.stringify([CONVERSATION_ID])
  );
  startErrorReporting();

  let context: SettingsProps | undefined;
  const Consumer = () => {
    context = useSettings();
    return null;
  };
  render(
    <SettingsContextProvider settings={{ accountId: "a", agentSlug: "b" }}>
      <Consumer />
    </SettingsContextProvider>
  );
  await act(async () => {
    await context?.fetchConversation();
  });

  const urls = fetchMock.mock.calls.map(([url]) => String(url));
  expect(urls.some((url) => url.includes(CONVERSATION_ID))).toBe(true);
  const reports = fetchMock.mock.calls
    .filter(([url]) => String(url).includes("sentry.zauberware.com"))
    .map(([, request]) => String(request.body));
  expect(reports).toHaveLength(1);
  expect(reports[0]).toContain("Could not load or recreate conversation");
  expect(reports[0]).not.toContain(CONVERSATION_ID);
});
