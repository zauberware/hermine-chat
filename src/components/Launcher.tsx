import { MessageCircle } from "lucide-react";
import type { WidgetSettings } from "../settings";

const LOCATIONS: Record<string, string> = {
  top: "top-0",
  center: "top-1/2 -translate-y-1/2",
  bottom: "bottom-0",
};

/** The round button at the edge of the page. It opens the chat as soon as there is a window. */
export function Launcher({ settings }: { settings: WidgetSettings }) {
  return (
    <button
      type="button"
      aria-label={settings.chatTitle ?? "Chat"}
      className={`fixed right-0 m-6 grid size-14 cursor-pointer place-items-center rounded-pill bg-primary text-primary-foreground shadow-(--shadow-float) outline-none transition-colors hover:bg-primary-hover focus-visible:ring-[3px] focus-visible:ring-ring-soft ${LOCATIONS[settings.location] ?? LOCATIONS.bottom}`}
      style={{
        marginTop: settings.spacingTop,
        marginRight: settings.spacingRight,
        marginBottom: settings.spacingBottom,
        width: settings.floatingButtonWidth,
        height: settings.floatingButtonHeight,
      }}
    >
      <MessageCircle className="size-[45%]" />
    </button>
  );
}
