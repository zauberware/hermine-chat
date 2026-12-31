import { X } from "lucide-react";
import type { WidgetSettings } from "../settings";
import { t } from "../translations";
import { AgentAvatar } from "./AgentAvatar";
import { IconButton } from "./IconButton";

// Version 1 allowed both ways to break a line.
const withBreaks = (text: string) => text.replaceAll("<br>", "\n");

/** Invites to the chat next to the button, until the visitor opens it or puts this away. */
export function Teaser({
  settings,
  image,
  name,
  onOpen,
  onDismiss,
}: {
  settings: WidgetSettings;
  image?: string | null;
  name: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="flex max-w-[320px] items-start rounded-card border border-border bg-card text-card-foreground shadow-(--hermine-shadow-pop)">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-card p-4 pr-0 text-left whitespace-pre-line focus-visible:outline-2 focus-visible:outline-foreground"
      >
        <AgentAvatar image={image} name={name} className="size-10" />
        <span className="min-w-0 wrap-break-word">
          <span className="block font-semibold">
            {withBreaks(
              settings.teaserText ?? settings.chatTitle ?? t("teaserText"),
            )}
          </span>{" "}
          <span className="block text-muted-foreground">
            {withBreaks(
              settings.teaserSubText ??
                settings.chatDescription ??
                t("teaserSubText"),
            )}
          </span>
        </span>
      </button>
      <IconButton
        icon={X}
        label={t("dismissTeaser")}
        onClick={onDismiss}
        className="m-1 text-muted-foreground"
      />
    </div>
  );
}
