import React from "react";
import { render, waitFor } from "@testing-library/react";
import SettingsContextProvider from "../../context";
import FloatingContainer from "./FloatingContainer";

// They import an ES module and SVG files, which Jest does not transform here.
jest.mock("../chatWindow", () => () => null);
jest.mock("../floatingButton/FloatingButton", () => () => null);
jest.mock("../chatTeaser/ChatTeaser", () => () => null);

it("keeps the address of the page intact when a link opens the chat", async () => {
  (window as any).fetch = jest.fn(() =>
    Promise.resolve({ headers: { get: () => null }, json: async () => ({}) })
  );
  // jsdom has no Headers, this class has the methods the widget calls.
  (window as any).Headers = URLSearchParams;
  jest.spyOn(console, "debug").mockImplementation();
  jest.spyOn(console, "error").mockImplementation();
  window.history.replaceState(
    { router: "state of the page" },
    "",
    "/shop?hermine_chat_open=true&email=visitor%40example.com#details"
  );

  render(
    <SettingsContextProvider settings={{ accountId: "a", agentSlug: "b" }}>
      <FloatingContainer />
    </SettingsContextProvider>
  );

  await waitFor(() =>
    expect(window.location.href).not.toContain("hermine_chat_open")
  );
  expect(window.location.pathname).toBe("/shop");
  expect(window.location.search).toBe("?email=visitor%40example.com");
  expect(window.location.hash).toBe("#details");
  expect(window.history.state).toEqual({ router: "state of the page" });
});
