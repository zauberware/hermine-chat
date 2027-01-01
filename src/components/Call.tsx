import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Fragment, useId, useLayoutEffect, useRef, type RefObject } from "react";
import { language, t } from "../translations";
import { useCall } from "../useCall";
import type { Server } from "../useMessages";
import { AgentAvatar } from "./AgentAvatar";
import { Button } from "./Button";
import { RecordingWave } from "./RecordingWave";

/** What takes turns while the visitor talks. A screen reader would talk over it. */
const TURNS = ["listening", "callThinking", "callSpeaking"];

/** A call with the assistant, in place of the messages. */
export function Call({
  server,
  name,
  image,
  answering,
  escape,
  atStake,
  onOver,
  onClose,
}: {
  server: Server;
  name: string;
  image?: string | null;
  /** The assistant still writes. In the chat, its answer would end up before the call. */
  answering: boolean;
  /** What the Escape key does, wherever the focus is in the chat. */
  escape: RefObject<(() => void) | undefined>;
  atStake: RefObject<{ call: boolean }>;
  /** There was a call, and it is over. */
  onOver: () => void;
  /** Ends the call too. */
  onClose: () => void;
}) {
  const { state, result, microphone, muted, start, toggleMute } = useCall(server, onOver);
  const view = useRef<HTMLDivElement>(null);
  const title = useId();
  const hint = useId();
  const active = state !== undefined;
  const connected = active && TURNS.includes(state);
  /** Also during an interruption: the button can have the focus. */
  const canMute = connected || state === "callInterrupted";
  const notice = state ?? (answering ? "callLater" : result);
  const refused = result === "callRefused";

  useLayoutEffect(() => {
    // During a call it would hang up by accident.
    escape.current = active ? undefined : onClose;
  });
  useLayoutEffect(() => {
    atStake.current.call = active;
    return () => {
      atStake.current.call = false;
    };
  }, [active]);
  // The button that was clicked is gone.
  useLayoutEffect(() => view.current?.focus({ preventScroll: true }), []);
  useLayoutEffect(() => {
    // Unless the visitor has gone on in the page.
    const now = document.activeElement;
    if (!now || now === document.body) view.current?.focus({ preventScroll: true });
  }, [active]);

  return (
    <div
      ref={view}
      role="group"
      aria-labelledby={title}
      tabIndex={-1}
      lang={language()}
      className="relative mx-auto flex min-h-60 w-full max-w-sm flex-1 flex-col items-center justify-center-safe gap-4 overflow-y-auto p-6 text-center outline-none *:shrink-0"
    >
      <AgentAvatar
        image={image}
        name={name}
        className={`size-24 text-lg transition-shadow [@media(max-height:480px)]:hidden ${state === "callSpeaking" ? "ring-4 ring-primary-text" : ""}`}
      />
      <p id={title} className="font-display text-lg font-medium">
        {t("call")}
      </p>
      {/* The height of two lines during a call, or the buttons would jump. */}
      {connected && (
        <p className="h-5">{!(muted && state === "listening") && t(state)}</p>
      )}
      <div
        role="status"
        className={
          !active ? "empty:-mt-4" : !connected ? "min-h-14" : muted ? "h-5" : "sr-only"
        }
      >
        {connected ? t(muted ? "callMuted" : "callConnected") : notice && t(notice)}
      </div>
      {connected && microphone && !muted && (
        // Below another text, it would look like the voice of the assistant.
        <div className={`flex h-5 items-center ${state === "listening" ? "" : "invisible"}`}>
          <RecordingWave stream={microphone} />
        </div>
      )}
      {!active && !result && (
        <p id={hint} className="text-sm text-muted-foreground">
          {t("callNotice")}
        </p>
      )}
      {/* One line from 320px on, or the buttons would change places. */}
      <div className="-mx-4 flex flex-wrap justify-center gap-3">
        {/* The keys keep a button from turning into another one under the finger. */}
        {active ? (
          <Fragment key="call">
            {/* From the start, or it would come up where the visitor is about to hang up. */}
            <Button
              look="outline"
              aria-disabled={!canMute}
              onClick={canMute ? toggleMute : undefined}
            >
              {muted ? <MicOff /> : <Mic />}
              {t(muted ? "callUnmute" : "callMute")}
            </Button>
            <Button look="destructive" onClick={onClose}>
              <PhoneOff />
              {t(state === "microphoneWaiting" ? "cancel" : "callHangUp")}
            </Button>
          </Fragment>
        ) : (
          <Fragment key="start">
            <Button
              look={refused ? "outline" : "primary"}
              aria-describedby={result ? undefined : hint}
              aria-disabled={answering}
              onClick={answering ? undefined : start}
            >
              <Phone />
              {t("callStart")}
            </Button>
            {/* Where the visitor may be about to hang up when the call ends on its own. */}
            <Button look={refused ? "primary" : "outline"} onClick={onClose}>
              {t("callBack")}
            </Button>
          </Fragment>
        )}
      </div>
    </div>
  );
}
