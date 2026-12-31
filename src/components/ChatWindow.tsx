import type { RefObject } from "react";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import type { useConversation } from "../useConversation";
import { useConsent } from "../useConsent";
import { Button } from "./Button";
import { Chat } from "./Chat";
import { Header } from "./Header";

const SHADOWS = {
  none: "",
  small: "md:shadow-(--hermine-shadow-bubble)",
  large: "md:shadow-(--hermine-shadow-panel)",
};

/** The open chat. Below md and on request it fills the screen. */
export function ChatWindow({
  ref,
  settings,
  title,
  chat,
  fullScreen,
  onFullScreen,
  onClose,
}: {
  ref: RefObject<HTMLDivElement | null>;
  settings: WidgetSettings;
  title: string;
  chat: ReturnType<typeof useConversation>;
  fullScreen: boolean;
  onFullScreen: () => void;
  onClose: () => void;
}) {
  const { conversation, status } = chat;
  const consent = useConsent(settings.privacyDisclaimerTtlHours);
  /** For a button that goes away. The focus has to stay in the chat. */
  const keepFocus = () => ref.current?.focus();

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      className={`fixed inset-0 z-10 flex flex-col overflow-hidden bg-background outline-none ${
        fullScreen
          ? ""
          : `md:static md:h-[640px] md:max-h-full md:w-[400px] md:rounded-panel md:border md:border-border ${SHADOWS[settings.shadow]}`
      }`}
    >
      <Header
        settings={settings}
        title={title}
        conversation={conversation}
        fullScreen={fullScreen}
        onFullScreen={onFullScreen}
        onNewConversation={chat.startNew}
        onClose={onClose}
      />
      {status === "ready" && conversation ? (
        <Chat
          key={conversation.conversationId}
          settings={settings}
          conversation={conversation}
          accepted={consent.accepted}
          onAccept={() => {
            keepFocus();
            consent.accept();
          }}
        />
      ) : (
        <div
          role="status"
          lang={language()}
          className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-muted-foreground"
        >
          {status === "loading" && t("loading")}
          {status === "failed" && (
            <>
              {t("loadFailed")}
              <Button
                look="outline"
                onClick={() => {
                  keepFocus();
                  chat.tryAgain();
                }}
              >
                {t("tryAgain")}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
