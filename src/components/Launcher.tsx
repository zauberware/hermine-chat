import { Bot, ChevronDown, MessageCircle } from "lucide-react";
import { useEffect, useId, useState, type Ref } from "react";
import type { WidgetSettings } from "../settings";
import { AgentImage } from "./AgentImage";
import { HermineLogo } from "./HermineLogo";

const ICONS = {
  chat: MessageCircle,
  logo: HermineLogo,
  robot: Bot,
  // Until the picture is there.
  image: MessageCircle,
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
  /** With Escape, until the next time. */
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    if (!tooltip) return;
    // On the document, the focus can be anywhere while the pointer is here.
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (key === "Escape") setDismissed(true);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [tooltip]);
  const Icon = open ? ChevronDown : ICONS[icon];

  return (
    <div
      onMouseEnter={() => setDismissed(false)}
      onFocus={() => setDismissed(false)}
      className={`relative shrink-0 ${className}`}
    >
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-expanded={open}
        aria-label={settings.chatTitle ?? "Chat"}
        aria-describedby={tooltip && tooltipId}
        className={`peer grid size-14 cursor-pointer place-items-center overflow-hidden rounded-pill border border-transparent bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-background focus-visible:outline-offset-2 ${SHADOWS[settings.shadow]}`}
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
        // [:hover] instead of hover, which leaves out touch devices. The padding is the way to
        // the text, it has to stay when the pointer goes there.
        <span
          id={tooltipId}
          role="tooltip"
          className={`invisible absolute right-0 w-max max-w-[240px] opacity-0 transition-opacity peer-focus-visible:visible peer-focus-visible:opacity-100 [:hover>&]:visible [:hover>&]:opacity-100 ${settings.location === "top" ? "top-full pt-3" : "bottom-full pb-3"} ${tooltipOnTouch === false ? "[@media(hover:none)]:hidden" : ""} ${dismissed ? "hidden" : ""}`}
        >
          <span className="block rounded-md wrap-break-word bg-foreground px-3 py-1.5 text-xs text-background">
            {tooltip}
          </span>
        </span>
      )}
    </div>
  );
}
