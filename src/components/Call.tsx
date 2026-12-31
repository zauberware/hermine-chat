import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Fragment, useLayoutEffect, useRef } from "react";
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
  onClose,
}: {
  server: Server;
  name: string;
  image?: string | null;
  /** Ends the call too. The argument says whether there was one. */
  onClose: (called: boolean) => void;
}) {
  const { state, result, microphone, muted, start, toggleMute } = useCall(server);
  const view = useRef<HTMLDivElement>(null);
  const active = state !== undefined;
  const connected = active && TURNS.includes(state);
  const notice = connected ? muted && "callMuted" : (state ?? result);
  const leave = () => onClose(active || result !== undefined);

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
      aria-label={t("call")}
      tabIndex={-1}
      lang={language()}
      className="mx-auto flex min-h-0 w-full max-w-sm flex-1 flex-col items-center justify-center-safe gap-4 overflow-y-auto p-6 text-center outline-none *:shrink-0"
    >
      <AgentAvatar
        image={image}
        name={name}
        className={`size-24 text-lg transition-shadow [@media(max-height:480px)]:hidden ${state === "callSpeaking" ? "ring-4 ring-primary-text" : ""}`}
      />
      <div role="status" className="empty:hidden">
        {notice && t(notice)}
      </div>
      {connected && !(muted && state === "listening") && <p>{t(state)}</p>}
      {connected && microphone && <RecordingWave stream={microphone} />}
      {!active && <p className="text-sm text-muted-foreground">{t("callNotice")}</p>}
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
            <Button look="destructive" onClick={leave}>
              <PhoneOff />
              {t("callHangUp")}
            </Button>
          </Fragment>
        ) : (
          <Fragment key="start">
            <Button look="primary" onClick={start}>
              <Phone />
              {t("callStart")}
            </Button>
            {/* Where the visitor may be about to hang up when the call ends on its own. */}
            <Button look="outline" onClick={leave}>
              {t("callBack")}
            </Button>
          </Fragment>
        )}
      </div>
    </div>
  );
}
