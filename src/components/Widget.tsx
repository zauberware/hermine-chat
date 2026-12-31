import type { CSSProperties } from "react";
import type { WidgetSettings } from "../settings";
import { useConversation } from "../useConversation";
import { Launcher } from "./Launcher";

// On phones always in the corner with 10px, the spacing of the page applies from xs on.
// The centre is the middle of what the margins leave, so the spacing counts twice.
const LOCATIONS: Record<string, string> = {
  top: "flex-col-reverse justify-end xs:mt-(--hermine-spacing-top,24px)",
  center:
    "flex-col justify-end xs:mt-[calc(2*var(--hermine-spacing-top,0px))] xs:mb-0 xs:flex-row xs:items-center",
  bottom: "flex-col justify-end xs:mb-(--hermine-spacing-bottom,24px)",
};

// React adds the px to a style, but not to a variable.
const inPx = (spacing?: string | number) =>
  typeof spacing === "number" ? `${spacing}px` : spacing;

/** What the widget puts at the edge of the page. The page stays usable between the parts. */
export function Widget({ settings }: { settings: WidgetSettings }) {
  const conversation = useConversation(
    settings,
    settings.floatingButtonIcon === "image",
  );

  return (
    <div
      className={`pointer-events-none fixed inset-0 m-[10px] flex items-end gap-3 *:pointer-events-auto xs:mr-(--hermine-spacing-right,24px) ${LOCATIONS[settings.location] ?? LOCATIONS.bottom}`}
      style={
        {
          "--hermine-spacing-top": inPx(settings.spacingTop),
          "--hermine-spacing-right": inPx(settings.spacingRight),
          "--hermine-spacing-bottom": inPx(settings.spacingBottom),
        } as CSSProperties
      }
    >
      <Launcher settings={settings} image={conversation?.imageUrl} />
    </div>
  );
}
