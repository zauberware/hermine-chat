import { Bot, ChevronDown, MessageCircle } from "lucide-react";
import { useId, type ComponentType, type Ref } from "react";
import type { WidgetSettings } from "../settings";
import { AgentImage } from "./AgentImage";
import { HermineLogo } from "./HermineLogo";

const ICONS: Record<string, ComponentType<{ className?: string }>> = {
  robot: Bot,
  logo: HermineLogo,
};

const SHADOWS = {
  none: "",
  small: "shadow-(--hermine-shadow-bubble)",
  large: "shadow-(--hermine-shadow-float)",
};

/**
 * The round button at the edge of the page, opens and closes the chat.
 * High contrast modes make the transparent border visible.
 */
export function Launcher({
  ref,
  settings,
  image,
  tooltip,
  open,
  onClick,
  className,
}: {
  ref: Ref<HTMLButtonElement>;
  settings: WidgetSettings;
  image?: string | null;
  tooltip?: string;
  open: boolean;
  onClick: () => void;
  className: string;
}) {
  const tooltipId = useId();
  const {
    floatingButtonIcon: icon,
    floatingButtonTooltipShowOnMobile: tooltipOnTouch,
  } = settings;
  const Icon = open ? ChevronDown : (ICONS[icon ?? "chat"] ?? MessageCircle);

  return (
    <div className={`relative shrink-0 ${className}`}>
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-expanded={open}
        aria-label={settings.chatTitle ?? "Chat"}
        aria-describedby={tooltip && tooltipId}
        className={`peer grid size-14 cursor-pointer place-items-center overflow-hidden rounded-pill border border-transparent bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${SHADOWS[settings.shadow]}`}
        style={{
          width: settings.floatingButtonWidth,
          height: settings.floatingButtonHeight,
        }}
      >
        <AgentImage src={icon === "image" && !open ? image : undefined}>
          <Icon className="size-[45%]" />
        </AgentImage>
      </button>
      {tooltip && (
        // [:hover] instead of hover, which leaves out touch devices.
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none invisible absolute right-0 w-max max-w-[240px] rounded-md bg-foreground px-3 py-1.5 text-xs text-background opacity-0 transition-opacity peer-focus-visible:visible peer-focus-visible:opacity-100 peer-[:hover]:visible peer-[:hover]:opacity-100 ${settings.location === "top" ? "top-full mt-3" : "bottom-full mb-3"} ${tooltipOnTouch === false ? "[@media(hover:none)]:hidden" : ""}`}
        >
          {tooltip}
        </span>
      )}
    </div>
  );
}
