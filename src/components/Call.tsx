import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Fragment, useId, useLayoutEffect, useRef } from "react";
import { language, t } from "../translations";
import { useCall } from "../useCall";
import type { Server } from "../useMessages";
import { AgentAvatar } from "./AgentAvatar";
import { Button } from "./Button";
import { RecordingWave } from "./RecordingWave";

/** What takes turns while the visitor talks. A screen reader would talk over it. */
const TURNS = ["listening", "answering", "callSpeaking"];

/** A call with the assistant, in place of the messages. */
export function Call({
  server,
  name,
  image,
  onOver,
  onClose,
}: {
  server: Server;
  name: string;
  image?: string | null;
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
  const listens = state === "listening" && !muted;
  const refused = result === "callRefused";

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
      onKeyDown={(event) => {
        // During a call it would hang up by accident.
        if (event.key === "Escape" && !active) onClose();
      }}
      className="relative mx-auto flex min-h-0 w-full max-w-sm flex-1 flex-col items-center justify-center-safe gap-4 overflow-y-auto p-6 text-center outline-none *:shrink-0"
    >
      <AgentAvatar
        image={image}
        name={name}
        className={`size-24 text-lg transition-shadow [@media(max-height:480px)]:hidden ${state === "callSpeaking" ? "ring-4 ring-primary-text" : ""}`}
      />
      <p id={title} className="font-display text-lg font-medium">
        {t("call")}
      </p>
      <div
        role="status"
        className={connected && !muted ? "sr-only" : "empty:-mt-4"}
      >
        {connected
          ? t(muted ? "callMuted" : "callConnected")
          : (active || result) && t(state ?? result!)}
      </div>
      {connected && (
        <>
          {/* Empty lines keep their room, or the buttons would jump. */}
          <p className="min-h-5">{(listens || state !== "listening") && t(state)}</p>
          <div className="h-4">
            {listens && microphone && <RecordingWave stream={microphone} />}
          </div>
        </>
      )}
      {!active && !result && (
        <p id={hint} className="text-sm text-muted-foreground">
          {t("callNotice")}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {/* The keys keep a button from turning into another one under the finger. */}
        {active ? (
          <Fragment key="call">
            {/* Stays during an interruption, it can have the focus. */}
            {(connected || state === "callInterrupted") && (
              <Button look="outline" onClick={toggleMute}>
                {muted ? <MicOff /> : <Mic />}
                {t(muted ? "callUnmute" : "callMute")}
              </Button>
            )}
            <Button look="destructive" onClick={onClose}>
              <PhoneOff />
              {t(state === "microphoneWaiting" ? "cancel" : "callHangUp")}
            </Button>
          </Fragment>
        ) : (
          <Fragment key="start">
            <Button
              look={refused ? "outline" : "primary"}
              aria-describedby={hint}
              onClick={start}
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
