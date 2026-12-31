import { useState } from "react";
import type { IConversation } from "../api";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import { useMessages } from "../useMessages";
import { Composer } from "./Composer";
import { Thread } from "./Thread";

/** The messages of a conversation and the field for the next one. */
export function Chat({
  settings,
  conversation,
}: {
  settings: WidgetSettings;
  conversation: IConversation;
}) {
  const { messages, running, stopping, failure, send, stop } = useMessages(
    settings,
    conversation,
  );
  const [draft, setDraft] = useState("");
  const { inputPlaceholderDe, inputPlaceholderEn } = conversation;

  const submit = async (text: string) => {
    // The visitor may have gone on writing in the meantime.
    if (!(await send(text))) setDraft((next) => next || text);
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
      <Thread
        messages={messages}
        target={settings.target}
        prompts={conversation.prompts}
        onPrompt={submit}
      />
      <p
        role="status"
        lang={language()}
        className="px-4 pb-2 text-xs text-destructive empty:hidden"
      >
        {failure && t(failure)}
      </p>
      <Composer
        value={draft}
        onChange={setDraft}
        placeholder={
          settings.textInputPlaceholder ||
          (language() === "de" ? inputPlaceholderDe : inputPlaceholderEn) ||
          t("messagePlaceholder")
        }
        running={running}
        stopping={stopping}
        onSend={(text) => {
          setDraft("");
          submit(text);
        }}
        onStop={stop}
      />
    </div>
  );
}
