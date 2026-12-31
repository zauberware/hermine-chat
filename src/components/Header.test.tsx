import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { IConversation } from "../api";
import { adoptSettings } from "../settings";
import { Header } from "./Header";

afterEach(cleanup);

const { settings } = adoptSettings({ accountId: "account", agentSlug: "agent" });
const nothing = () => {};

const show = (call?: boolean, onCall?: () => void) =>
  render(
    <Header
      settings={settings}
      title="Chat"
      conversation={
        call === undefined ? undefined : ({ voice: { call } } as IConversation)
      }
      fullScreen={false}
      onFullScreen={nothing}
      onNewConversation={nothing}
      onCall={onCall}
      onClose={nothing}
    />,
  );

it.each([
  ["the agent allows it", true, nothing, 1],
  ["the agent does not allow it", false, nothing, 0],
  ["nothing is known about the agent yet", undefined, nothing, 0],
  ["the widget cannot call", true, undefined, 0],
] as const)("offers a call only if allowed: %s", (_, call, onCall, buttons) => {
  show(call, onCall);
  expect(screen.queryAllByRole("button", { name: /Anrufen|Call/ })).toHaveLength(
    buttons,
  );
});
