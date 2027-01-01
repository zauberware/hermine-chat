import {
  Activity,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import {
  deleteConversationRemote,
  exportConversation,
  loadConversation,
  type IAgent,
  type IConversation,
} from "../api";
import type { WidgetSettings } from "../settings";
import { ownConversationId, storedConversations } from "../storedConversation";
import { language, t } from "../translations";
import { createFetchConfig } from "../utils";
import { canCall } from "../useCall";
import type { useConsent } from "../useConsent";
import type { useLoaded } from "../useLoaded";
import { Button } from "./Button";
import { Chat } from "./Chat";
import { DeleteDialog } from "./DeleteDialog";
import { Header } from "./Header";
import { HermineCredit } from "./HermineCredit";
import { NewConversationDialog } from "./NewConversationDialog";
import { PrivacyMenu } from "./PrivacyMenu";
import { PrivacyNotice } from "./PrivacyNotice";
import { hasStarted } from "./Thread";
import { Welcome } from "./Welcome";

const SHADOWS = {
  none: "",
  small: "md:shadow-(--hermine-shadow-bubble)",
  large: "md:shadow-(--hermine-shadow-panel)",
};

/** On a low screen, for example with a strong zoom, the whole window scrolls. */
export const windowLook = ({ shadow }: WidgetSettings, fullScreen: boolean) =>
  `fixed inset-0 z-10 flex flex-col overflow-x-hidden overflow-y-auto bg-background outline-none ${
    fullScreen
      ? ""
      : `md:relative md:h-[640px] md:max-h-full md:w-[400px] md:rounded-panel md:border md:border-border ${SHADOWS[shadow]}`
  }`;

/** The open chat. Below md and on request it fills the screen. */
export function ChatWindow({
  ref,
  settings,
  title,
  agent: { value: agent, ...agentLoading },
  consent: { accepted, ...consent },
  chat,
  fullScreen,
  covers,
  onFullScreen,
  onClose,
}: {
  ref: RefObject<HTMLDivElement | null>;
  settings: WidgetSettings;
  title: string;
  agent: ReturnType<typeof useLoaded<IAgent>>;
  /** Nothing of the chat is loaded before. */
  consent: ReturnType<typeof useConsent>;
  chat: ReturnType<typeof useLoaded<IConversation>>;
  fullScreen: boolean;
  /** The window hides the page, on request or because the screen is small. */
  covers: boolean;
  onFullScreen: () => void;
  onClose: () => void;
}) {
  const { value: conversation } = chat;
  /** Finds out whether there is anything to ask about before a new conversation. */
  const [checking, setChecking] = useState(false);
  /** What the visitor waits for, if anything. */
  const { status: loading, tryAgain } = accepted ? chat : agentLoading;
  const status = checking ? "loading" : loading;
  const ready = accepted && status === "ready" && conversation;
  /** The visitor has just agreed. The notice stays until there is the chat. */
  const [starting, setStarting] = useState(false);
  const welcomes =
    agent !== undefined && (!accepted || (starting && status === "loading"));
  /** For a button that goes away. The focus has to stay in the chat. */
  const keepFocus = () => ref.current?.focus();
  /** The visitor reads the privacy notice again. */
  const [reading, setReading] = useState(false);
  const privacyButton = useRef<HTMLButtonElement>(null);
  /** What came of a choice in the privacy menu. */
  const [result, setResult] = useState<ReactNode>();
  const clearResult = () => setResult(undefined);
  /** Set by a conversation that is gone. */
  const takeAlong = useRef("");
  /** The conversation that shows a call in place of its messages. */
  const [callIn, setCallIn] = useState<string>();
  const calling = !!ready && callIn === conversation.conversationId;
  /** Set by the view of a call. */
  const escape = useRef<() => void>(undefined);
  /** Set by the chat and the call. */
  const atStake = useRef({ chat: false, call: false });
  const [question, setQuestion] = useState<{
    about: "delete" | "new";
    endsCall: boolean;
  }>();
  const ask = (about: "delete" | "new") =>
    setQuestion({ about, endsCall: atStake.current.call });
  const isShown = useRef(false);
  const [exporting, setExporting] = useState(false);
  /** Whoever does not agree again can still download and delete the last chat. */
  const conversationId = conversation?.conversationId ?? ownConversationId(settings);
  const withActions = settings.privacyActionsEnabled !== false;

  const download = async (id: string) => {
    setResult(t("exporting"));
    setExporting(true);
    const outcome = await exportConversation(id, settings).catch(() => undefined);
    setExporting(false);
    setResult(
      outcome === "exported" ? (
        t("exported")
      ) : (
        <span className="text-destructive">{t(outcome ?? "exportFailed")}</span>
      ),
    );
  };
  /** Says so if the next chat is one that another tab has started. */
  const otherTab = (left?: string) => {
    const stored = ownConversationId(settings);
    return left && stored && stored !== left ? t("otherTab") : undefined;
  };
  /** Resolves to false if it is still there. */
  const deleteChat = async (id: string) => {
    // Hangs up first, or the voice server would go on writing into the chat.
    flushSync(() => setCallIn(undefined));
    const outcome = await deleteConversationRemote(id, settings).catch(
      () => undefined,
    );
    if (outcome) {
      // First, because the dialog gives the focus back to a button.
      flushSync(() => setQuestion(undefined));
      keepFocus();
      setResult([t(outcome), otherTab(id)].filter(Boolean).join(" "));
      takeAlong.current = "";
      chat.forget();
    }
    return outcome !== undefined;
  };
  const startNew = () => {
    setResult(otherTab(conversation?.conversationId));
    setCallIn(undefined);
    // The one of another tab comes before a new one.
    chat.startNew(
      conversation ? [conversation.conversationId] : storedConversations(settings),
    );
  };
  /** Whether the visitor has anything stored in the chat. */
  const hasContent = () =>
    atStake.current.chat ||
    atStake.current.call ||
    // Nobody knows as long as it is not loaded.
    (chat.status === "failed" && storedConversations(settings).length > 0);
  /** Another tab can have used the same chat. */
  const isUsedElsewhere = async () => {
    if (!ready) return false;
    const { target, agentSlug, accountId } = settings;
    const config = createFetchConfig(agentSlug, accountId);
    try {
      const saved = await loadConversation(conversation.conversationId, target, config);
      return saved !== undefined && hasStarted(saved.messages, []);
    } catch {
      // Better one question too many than a chat that is lost.
      return true;
    }
  };
  const askForNew = async () => {
    if (!hasContent()) {
      setChecking(true);
      const used = await isUsedElsewhere();
      setChecking(false);
      if (!isShown.current || !consent.isAccepted()) return;
      if (!used) return startNew();
    }
    ask("new");
  };

  // Also withdrawn in another tab.
  useLayoutEffect(() => {
    if (accepted) return;
    if (reading) {
      setReading(false);
      keepFocus();
    }
    setCallIn(undefined);
    setStarting(false);
  }, [accepted]);
  // Old news when the chat is opened again.
  useLayoutEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      clearResult();
      setReading(false);
      setCallIn(undefined);
      setStarting(false);
    };
  }, []);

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
      // The notice fills what can be seen of the window, so nothing may scroll behind it.
      className={`${windowLook(settings, fullScreen)} ${reading ? "overflow-y-hidden!" : ""}`}
    >
      {/* Out of reach while the notice covers it. */}
      <div inert={reading} className="contents">
        <Header
          settings={settings}
          title={title}
          agent={agent}
          fullScreen={fullScreen}
          onFullScreen={onFullScreen}
          onNewConversation={
            // Not before the visitor has the copy.
            accepted && status !== "loading" && !exporting ? askForNew : undefined
          }
          onCall={
            ready && conversation.voice?.call && !calling && canCall()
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
          className={
            welcomes
              ? "sr-only"
              : "flex flex-col items-center justify-center gap-3 text-center text-muted-foreground not-empty:flex-1 not-empty:p-4"
          }
        >
          {status === "loading" && t("loading")}
          {status === "failed" && (
            <>
              {t("loadFailed")}
              <Button
                look="outline"
                onClick={() => {
                  keepFocus();
                  tryAgain();
                }}
              >
                {t("tryAgain")}
              </Button>
            </>
          )}
        </div>
        {welcomes && (
          <Welcome
            agent={agent}
            target={settings.target}
            starting={starting}
            onAccept={() => {
              keepFocus();
              clearResult();
              setStarting(true);
              consent.accept();
              if (chat.status === "failed") chat.tryAgain();
            }}
          />
        )}
        {agent && conversation && chat.status === "ready" && (
          // Without the consent, it keeps what is in the field but has no connection.
          <Activity mode={accepted && !checking ? "visible" : "hidden"}>
            <Chat
              key={conversation.conversationId}
              settings={settings}
              agent={agent}
              conversation={conversation}
              isAccepted={consent.isAccepted}
              starting={starting}
              onStarted={() => setStarting(false)}
              onSend={clearResult}
              takeAlong={takeAlong}
              onStartNew={() => {
                keepFocus();
                startNew();
              }}
              title={title}
              calling={calling}
              escape={escape}
              atStake={atStake}
              onCallEnd={() => {
                keepFocus();
                setCallIn(undefined);
              }}
            />
          </Activity>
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
            {agent && (!accepted || status !== "loading") && (
              <PrivacyMenu
                conversationId={withActions ? conversationId : undefined}
                ref={privacyButton}
                withNotice={accepted && !!agent.privacyDisclaimer.trim()}
                exporting={exporting}
                onResult={setResult}
                onShowNotice={() => setReading(true)}
                onWithdraw={() => {
                  keepFocus();
                  setResult(
                    t(
                      !hasContent()
                        ? "withdrawn"
                        : withActions && conversationId
                          ? "withdrawnChatStays"
                          : "withdrawnChatStored",
                    ),
                  );
                  consent.withdraw();
                }}
                onExport={() => download(conversationId!)}
                onDelete={() => ask("delete")}
              />
            )}
            <HermineCredit />
          </div>
        </div>
      </div>
      {reading && agent && (
        <PrivacyNotice
          notice={agent.privacyDisclaimer}
          onClose={() => {
            // First, because the button takes no focus before.
            flushSync(() => setReading(false));
            privacyButton.current?.focus();
          }}
        />
      )}
      {question?.about === "delete" && (
        <DeleteDialog
          endsCall={question.endsCall && calling}
          onDelete={() => deleteChat(conversationId!)}
          onClose={() => setQuestion(undefined)}
        />
      )}
      {question?.about === "new" && (
        <NewConversationDialog
          endsCall={question.endsCall && calling}
          onDelete={
            withActions && conversationId
              ? () => deleteChat(conversationId)
              : undefined
          }
          onStart={() => {
            setQuestion(undefined);
            startNew();
          }}
          onClose={() => setQuestion(undefined)}
        />
      )}
    </div>
  );
}
