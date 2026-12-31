import {
  Activity,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type { WidgetSettings } from "../settings";
import { useConversation } from "../useConversation";
import { usePageOpeners } from "../usePageOpeners";
import { ChatWindow } from "./ChatWindow";
import { Launcher } from "./Launcher";
import { Teaser } from "./Teaser";

// On phones always in the corner with 10px, the spacing of the page applies from xs on.
// The centre is the middle of what the margins leave, so the spacing counts twice.
const LOCATIONS = {
  top: "flex-col-reverse justify-end xs:mt-(--hermine-spacing-top,24px)",
  center:
    "flex-col justify-end xs:mt-[calc(2*var(--hermine-spacing-top,0px))] xs:mb-0 xs:flex-row xs:items-center",
  bottom: "flex-col justify-end xs:mb-(--hermine-spacing-bottom,24px)",
};

// React adds the px to a style, but not to a variable.
const inPx = (spacing?: string | number) =>
  typeof spacing === "number" ? `${spacing}px` : spacing;

// The same key as in version 1.
const TEASER_DISMISSED = "hermine_teaser_dismissed";

const wantsTeaser = (settings: WidgetSettings) => {
  // As in version 1, a phone has no room for it.
  if (!settings.teaserEnabled || window.innerWidth <= 480) return false;
  try {
    return sessionStorage.getItem(TEASER_DISMISSED) !== "true";
  } catch {
    // The browser refuses the storage, for example without cookies.
    return true;
  }
};

const stopPropagation = (event: KeyboardEvent) => event.stopPropagation();

/** What the widget puts at the edge of the page. The page stays usable between the parts. */
export function Widget({ settings }: { settings: WidgetSettings }) {
  /** Not set until the first opening. */
  const [view, setView] = useState<"closed" | "window" | "fullScreen">();
  const [showsTeaser, setShowsTeaser] = useState(() => wantsTeaser(settings));
  const launcher = useRef<HTMLButtonElement>(null);
  const chatWindow = useRef<HTMLDivElement>(null);
  const isOpen = view === "window" || view === "fullScreen";
  const chat = useConversation(
    settings,
    isOpen || showsTeaser || settings.floatingButtonIcon === "image",
  );
  const image = chat.conversation?.imageUrl;
  const title = settings.chatTitle || chat.conversation?.agentName || "Chat";

  const dismissTeaser = () => {
    setShowsTeaser(false);
    try {
      sessionStorage.setItem(TEASER_DISMISSED, "true");
    } catch {
      // Then it comes back with the next page.
    }
  };
  const open = () => {
    if (showsTeaser) dismissTeaser();
    if (!isOpen) setView("window");
    // The picture may have failed long ago, with the page.
    if (chat.status === "failed") chat.tryAgain();
  };
  const close = () => setView("closed");
  const toggle = isOpen ? close : open;
  usePageOpeners(open, toggle);

  useEffect(() => {
    if (!isOpen) return;
    // Seen from the page, everything in the widget is its host. That one takes no focus.
    const before = document.activeElement as HTMLElement | null;
    const opened = chatWindow.current;
    opened?.focus();
    return () => {
      const button = launcher.current;
      const { host } = (button?.getRootNode() ?? {}) as Partial<ShadowRoot>;
      const now = document.activeElement;
      const inWidget = now === host || opened?.contains(now);
      // The visitor has gone on in the page.
      if (now && now !== document.body && !inWidget) return;
      button?.focus({ preventScroll: true });
      if (before !== document.body) before?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const onKeyDown = (event: KeyboardEvent) => {
    // Shortcuts of the page must not react to what a visitor types here.
    event.stopPropagation();
    // While composing, for example Japanese, Escape belongs to the input method.
    if (event.key === "Escape" && !event.nativeEvent.isComposing) close();
  };

  return (
    <div
      onKeyDown={onKeyDown}
      onKeyPress={stopPropagation}
      onKeyUp={stopPropagation}
      className={`pointer-events-none fixed inset-0 m-[10px] flex items-end gap-3 *:pointer-events-auto xs:mr-(--hermine-spacing-right,24px) ${LOCATIONS[settings.location]}`}
      style={
        {
          "--hermine-spacing-top": inPx(settings.spacingTop),
          "--hermine-spacing-right": inPx(settings.spacingRight),
          "--hermine-spacing-bottom": inPx(settings.spacingBottom),
        } as CSSProperties
      }
    >
      {view && (
        // Keeps the text in the field and the answer so far while the chat is closed.
        <Activity mode={isOpen ? "visible" : "hidden"}>
          <ChatWindow
            ref={chatWindow}
            settings={settings}
            title={title}
            chat={chat}
            fullScreen={view === "fullScreen"}
            onFullScreen={() =>
              setView(view === "fullScreen" ? "window" : "fullScreen")
            }
            onClose={close}
          />
        </Activity>
      )}
      {showsTeaser && (
        <Teaser
          settings={settings}
          image={image}
          name={title}
          onOpen={open}
          onDismiss={() => {
            dismissTeaser();
            launcher.current?.focus();
          }}
        />
      )}
      <Launcher
        ref={launcher}
        settings={settings}
        image={image}
        tooltip={
          isOpen || showsTeaser ? undefined : settings.floatingButtonTooltipText
        }
        open={isOpen}
        onClick={toggle}
        // Covered by the window then.
        className={
          view === "fullScreen" ? "invisible" : isOpen ? "max-md:invisible" : ""
        }
      />
    </div>
  );
}
