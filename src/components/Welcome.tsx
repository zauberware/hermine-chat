import type { IAgent } from "../api";
import { Consent } from "./Consent";
import { Thread } from "./Thread";

const nothing = () => {};

/** What there is without a chat: the welcome of the agent and its privacy notice. */
export function Welcome({
  agent: { welcomeMessage, privacyDisclaimer },
  target,
  starting,
  onAccept,
}: {
  agent: IAgent;
  target: string;
  /** The visitor has agreed, the chat is on its way. */
  starting: boolean;
  onAccept: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-60 w-full max-w-2xl flex-1 flex-col">
      <Thread
        messages={
          welcomeMessage?.trim()
            ? [
                {
                  id: "welcome",
                  message_type: "ai",
                  result: welcomeMessage,
                  is_finished: true,
                  has_errors: false,
                },
              ]
            : []
        }
        unsent={[]}
        refused={false}
        target={target}
        // They start a chat.
        prompts={[]}
        onPrompt={nothing}
        onRegenerate={nothing}
        onRate={async () => false}
      />
      <Consent text={privacyDisclaimer} starting={starting} onAccept={onAccept} />
    </div>
  );
}
