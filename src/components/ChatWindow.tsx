import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import type { useConversation } from "../useConversation";
import { canCall } from "../useCall";
import { useConsent } from "../useConsent";
import { Button } from "./Button";
import { Chat } from "./Chat";
import { Header } from "./Header";
import { HermineCredit } from "./HermineCredit";
import { PrivacyMenu } from "./PrivacyMenu";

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
  covers,
  onFullScreen,
  onClose,
}: {
  ref: RefObject<HTMLDivElement | null>;
  settings: WidgetSettings;
  title: string;
  chat: ReturnType<typeof useConversation>;
  fullScreen: boolean;
  /** The window hides the page, on request or because the screen is small. */
  covers: boolean;
  onFullScreen: () => void;
  onClose: () => void;
}) {
  const { conversation, status } = chat;
  const consent = useConsent(settings.privacyDisclaimerTtlHours);
  /** For a button that goes away. The focus has to stay in the chat. */
  const keepFocus = () => ref.current?.focus();
  /** What came of a choice in the privacy menu. */
  const [result, setResult] = useState<ReactNode>();
  const clearResult = () => setResult(undefined);
  /** What the visitor takes along to the next conversation. */
  const [firstDraft, setFirstDraft] = useState("");
  const startNew = (draft = "") => {
    setFirstDraft(draft);
    chat.startNew();
  };
  /** The conversation that shows a call in place of its messages. */
  const [callIn, setCallIn] = useState<string>();
  const calling =
    status === "ready" && callIn !== undefined && callIn === conversation?.conversationId;
  /** Set by the view of a call. */
  const escape = useRef<() => void>(undefined);
  // Old news when the chat is opened again.
  useLayoutEffect(
    () => () => {
      clearResult();
      setCallIn(undefined);
    },
    [],
  );

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      aria-modal={covers}
      onKeyDown={(event) => {
        if (!calling || event.key !== "Escape") return;
        // It would close the chat, and hang up by accident.
        event.stopPropagation();
        escape.current?.();
      }}
      // On a low screen, for example with a strong zoom, the whole window scrolls.
      className={`fixed inset-0 z-10 flex flex-col overflow-x-hidden overflow-y-auto bg-background outline-none ${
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
        onNewConversation={
          status === "loading"
            ? undefined
            : () => {
                clearResult();
                startNew();
              }
        }
        onCall={
          status === "ready" && conversation && consent.accepted && !calling && canCall()
            ? () => {
                clearResult();
                setCallIn(conversation.conversationId);
              }
            : undefined
        }
        onClose={onClose}
      />
      {/* Always there: a screen reader only tells what changes in it. */}
      <div
        role="status"
        lang={language()}
        className="flex flex-col items-center justify-center gap-3 text-center text-muted-foreground not-empty:flex-1 not-empty:p-4"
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
      {status === "ready" && conversation && (
        <Chat
          key={conversation.conversationId}
          settings={settings}
          conversation={conversation}
          accepted={consent.accepted}
          onAccept={() => {
            keepFocus();
            consent.accept();
          }}
          onSend={clearResult}
          firstDraft={firstDraft}
          onStartNew={(draft) => {
            keepFocus();
            clearResult();
            startNew(draft);
          }}
          title={title}
          calling={calling}
          escape={escape}
          onCallEnd={() => {
            keepFocus();
            setCallIn(undefined);
          }}
        />
      )}
      <div className="mx-auto w-full max-w-2xl shrink-0 px-3">
        <p
          role="status"
          lang={language()}
          className="px-2 text-xs text-muted-foreground not-empty:pb-1"
        >
          {result}
        </p>
        <div className="flex flex-wrap items-center">
          {status === "ready" && conversation && (
            <PrivacyMenu
              settings={settings}
              conversation={conversation}
              withNotice={consent.accepted}
              onResult={setResult}
              onDeleted={() => {
                keepFocus();
                startNew();
              }}
            />
          )}
          <HermineCredit />
        </div>
      </div>
    </div>
  );
}
