import { MessageCircle } from "lucide-react";
import type { CSSProperties } from "react";
import type { WidgetSettings } from "../settings";

// On phones always in the corner with 10px, the spacing of the page applies from xs on.
const LOCATIONS: Record<string, string> = {
  top: "top-0 mt-[10px] xs:mt-(--widget-top,24px)",
  center:
    "bottom-0 mb-[10px] xs:top-1/2 xs:bottom-auto xs:mt-(--widget-top,0px) xs:mb-0 xs:-translate-y-1/2",
  bottom: "bottom-0 mb-[10px] xs:mb-(--widget-bottom,24px)",
};

// React adds the px to a style, but not to a variable.
const inPx = (spacing?: string | number) =>
  typeof spacing === "number" ? `${spacing}px` : spacing;

/**
 * The round button at the edge of the page. It opens the chat as soon as there is a window.
 * High contrast modes make the transparent border visible.
 */
export function Launcher({ settings }: { settings: WidgetSettings }) {
  return (
    <button
      type="button"
      aria-label={settings.chatTitle ?? "Chat"}
      className={`fixed right-0 mr-[10px] grid border border-transparent size-14 cursor-pointer place-items-center rounded-pill bg-primary text-primary-foreground shadow-(--shadow-float) transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground xs:mr-(--widget-right,24px) ${LOCATIONS[settings.location] ?? LOCATIONS.bottom}`}
      style={
        {
          "--widget-top": inPx(settings.spacingTop),
          "--widget-right": inPx(settings.spacingRight),
          "--widget-bottom": inPx(settings.spacingBottom),
          width: settings.floatingButtonWidth,
          height: settings.floatingButtonHeight,
        } as CSSProperties
      }
    >
      <MessageCircle className="size-[45%]" />
    </button>
  );
}
