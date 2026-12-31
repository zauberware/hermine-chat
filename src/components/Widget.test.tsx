import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { removeLocalConversation } from "../api";
import { adoptSettings, type ISettings } from "../settings";
import { Widget } from "./Widget";

const IMAGE = "https://hermine.example/agent.png";

let fetchMock: ReturnType<typeof vi.fn>;

const show = (settings: Partial<ISettings> = {}) =>
  render(
    <Widget
      settings={
        adoptSettings({
          accountId: "account",
          agentSlug: "agent",
          target: "https://hermine.example",
          ...settings,
        }).settings
      }
    />,
  );

beforeEach(() => {
  localStorage.clear();
  fetchMock = vi.fn(async (url: string) =>
    Response.json(
      url.endsWith("/new")
        ? { conversation_id: "1", ownership_token: "token" }
        : { messages: [], prompts: [], imageUrl: IMAGE },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Also from the memory that stands in for the storage.
  removeLocalConversation("1");
  vi.unstubAllGlobals();
});

it("starts no conversation as long as nothing shows the agent", () => {
  show();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("shows the picture of the agent as soon as it is loaded", async () => {
  const { container } = show({ floatingButtonIcon: "image" });
  await vi.waitFor(() =>
    expect(container.querySelector("img")?.src).toBe(IMAGE),
  );
  // Until then, and for good if the page refuses the picture, the speech bubble.
  expect(container.querySelector("svg")).not.toBeNull();

  fireEvent.load(container.querySelector("img")!);
  expect(container.querySelector("svg")).toBeNull();
});

it("keeps the speech bubble if there is no conversation", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  const { container } = show({ floatingButtonIcon: "image" });
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

  expect(container.querySelector("svg")).not.toBeNull();
});

it.each([
  ["refuses the storage", () => vi.spyOn(window, "localStorage", "get")],
  ["has no room left in it", () => vi.spyOn(Storage.prototype, "setItem")],
])("goes on with the conversation where the browser %s", async (_, spy) => {
  (spy() as MockInstance).mockImplementation(() => {
    throw new DOMException("Denied");
  });
  const { container } = show({ floatingButtonIcon: "image" });
  await vi.waitFor(() =>
    expect(container.querySelector("img")?.src).toBe(IMAGE),
  );
  const [, { headers }] = fetchMock.mock.lastCall!;
  expect(headers.get("X-Conversation-Token")).toBe("token");
});

it("describes the button with the tooltip", () => {
  show({ floatingButtonTooltipText: "Fragen Sie uns" });
  const button = screen.getByRole("button", { name: "Chat" });

  expect(screen.getByRole("tooltip").textContent).toBe("Fragen Sie uns");
  expect(button.getAttribute("aria-describedby")).toBe(
    screen.getByRole("tooltip").id,
  );
});

it("has no tooltip without a text", () => {
  show();
  expect(screen.queryByRole("tooltip")).toBeNull();
});
