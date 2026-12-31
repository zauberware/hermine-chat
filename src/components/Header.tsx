import { ExternalLink, Maximize2, Minimize2, Phone, SquarePen, X } from "lucide-react";
import type { IAgent } from "../api";
import type { WidgetSettings } from "../settings";
import { t } from "../translations";
import { AgentAvatar } from "./AgentAvatar";
import { IconButton } from "./IconButton";

/** The top of the chat window: the agent and what a visitor can do. */
export function Header({
  settings,
  title,
  agent,
  fullScreen,
  onFullScreen,
  onNewConversation,
  onCall,
  onClose,
}: {
  settings: WidgetSettings;
  title: string;
  agent?: IAgent;
  fullScreen: boolean;
  onFullScreen: () => void;
  /** Not set while there is none to leave behind. */
  onNewConversation?: () => void;
  /** Not set while the visitor cannot call. */
  onCall?: () => void;
  onClose: () => void;
}) {
  const subtitle = settings.chatSubTitle || agent?.subtitle;
  const linkLabel = `${title}, ${t("openInNewTab")}`;
  const { target, accountId, agentSlug } = settings;

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
      <AgentAvatar
        image={agent?.imageUrl}
        name={title}
        className="size-8"
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {settings.withConversationManagement && agent ? (
            // The page only opens conversations that were started there.
            <a
              href={`${target}/c/${accountId}/${agentSlug}`}
              target="_blank"
              rel="noopener noreferrer"
              title={linkLabel}
              aria-label={linkLabel}
              className="inline-flex max-w-full items-center gap-1.5 rounded-sm hover:underline pointer-coarse:relative pointer-coarse:-my-2 pointer-coarse:min-h-11"
            >
              <span className="truncate">{title}</span>
              <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
            </a>
          ) : (
            <span title={title} className="block truncate">
              {title}
            </span>
          )}
        </p>
        {subtitle && (
          <p title={subtitle} className="truncate text-xs text-muted-foreground">
            {subtitle}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {onCall && (
          <IconButton icon={Phone} label={t("callAgent")} onClick={onCall} />
        )}
        <IconButton
          icon={SquarePen}
          label={t("newConversation")}
          disabled={!onNewConversation}
          onClick={onNewConversation}
        />
        {settings.fullScreenEnabled && (
          // Below md the window always fills the screen.
          <IconButton
            icon={fullScreen ? Minimize2 : Maximize2}
            label={t(fullScreen ? "exitFullScreen" : "fullScreen")}
            onClick={onFullScreen}
            className="max-md:hidden"
          />
        )}
        <IconButton icon={X} label={t("closeChat")} onClick={onClose} />
      </div>
    </div>
  );
}
