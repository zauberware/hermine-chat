import { Component, useLayoutEffect, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import type { WidgetSettings } from "../settings";
import { language, t } from "../translations";
import { Button } from "./Button";
import { windowLook } from "./ChatWindow";
import { IconButton } from "./IconButton";

/**
 * Without it, React would take the whole widget away, with its button. What the chat has
 * running, for example a call, ends as when the chat is closed. The root reports the crash.
 */
export class CrashGuard extends Component<
  { children: ReactNode; fallback: (reset: () => void) => ReactNode },
  { crashed: boolean }
> {
  static getDerivedStateFromError = () => ({ crashed: true });
  state = { crashed: false };
  reset = () => this.setState({ crashed: false });

  render() {
    return this.state.crashed ? this.props.fallback(this.reset) : this.props.children;
  }
}

/** In place of a chat that has crashed. */
export function CrashedWindow({
  ref,
  settings,
  title,
  fullScreen,
  covers,
  onTryAgain,
  onClose,
}: {
  ref: RefObject<HTMLDivElement | null>;
  settings: WidgetSettings;
  title: string;
  fullScreen: boolean;
  covers: boolean;
  onTryAgain: () => void;
  onClose: () => void;
}) {
  // The one that had it is gone.
  useLayoutEffect(() => ref.current?.focus(), []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      aria-modal={covers}
      className={windowLook(settings, fullScreen)}
    >
      <div className="flex justify-end px-4 py-3">
        <IconButton icon={X} label={t("closeChat")} onClick={onClose} />
      </div>
      <div
        role="alert"
        lang={language()}
        className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-muted-foreground"
      >
        {t("crashed")}
        <Button look="outline" onClick={onTryAgain}>
          {t("tryAgain")}
        </Button>
      </div>
    </div>
  );
}
