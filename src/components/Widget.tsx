import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type { WidgetSettings } from "../settings";
import { useConversation } from "../useConversation";
import { ChatWindow } from "./ChatWindow";
import { Launcher } from "./Launcher";
import { Teaser } from "./Teaser";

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

const LINK_PARAMETER = "hermine_chat_open=";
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

/** What the widget puts at the edge of the page. The page stays usable between the parts. */
export function Widget({ settings }: { settings: WidgetSettings }) {
  const [view, setView] = useState<"closed" | "window" | "fullScreen">(
    "closed",
  );
  const [teaserLeft, setTeaserLeft] = useState(() => wantsTeaser(settings));
  const launcher = useRef<HTMLButtonElement>(null);
  const chatWindow = useRef<HTMLDivElement>(null);
  const isOpen = view !== "closed";
  const showsTeaser = teaserLeft && !isOpen;
  const chat = useConversation(
    settings,
    isOpen || showsTeaser || settings.floatingButtonIcon === "image",
  );
  const image = chat.conversation?.imageUrl;
  const title = settings.chatTitle || chat.conversation?.agentName || "Chat";

  const dismissTeaser = () => {
    setTeaserLeft(false);
    try {
      sessionStorage.setItem(TEASER_DISMISSED, "true");
    } catch {
      // Then it comes back with the next page.
    }
  };
  const open = () => {
    if (teaserLeft) dismissTeaser();
    if (!isOpen) setView("window");
  };
  const close = () => setView("closed");
  const toggle = isOpen ? close : open;

  // After every render on purpose, as in version 1: a single page app changes the
  // address without loading the page. The first run removes the parameter.
  useEffect(() => {
    const { search, href } = window.location;
    const parameters = search.slice(1).split("&");
    const others = parameters.filter((it) => !it.startsWith(LINK_PARAMETER));
    if (others.length === parameters.length) return;
    // Not with URLSearchParams, which writes the other parameters in its own way.
    const rest = others.length > 0 ? `?${others.join("&")}` : "";
    window.history.replaceState(
      window.history.state,
      "",
      href.replace(search, () => rest),
    );
    open();
  });

  // On the document, because the page can add its elements later.
  useEffect(() => {
    const onPageClick = ({ target }: MouseEvent) => {
      // The page may have replaced its content, and the widget with it.
      if (!launcher.current?.isConnected || !(target instanceof Element)) return;
      if (target.closest(".hermine-chat-opener")) open();
      else if (target.closest(".hermine-chat-toggler")) toggle();
    };
    document.addEventListener("click", onPageClick, true);
    return () => document.removeEventListener("click", onPageClick, true);
  });

  useEffect(() => {
    if (!isOpen) return;
    // For the page, everything in the widget is its host. That one takes no focus.
    const before = document.activeElement as HTMLElement | null;
    chatWindow.current?.focus();
    return () => {
      launcher.current?.focus();
      if (before !== document.body) before?.focus();
    };
  }, [isOpen]);

  const onKeyDown = ({ key }: KeyboardEvent) => {
    if (key === "Escape") close();
  };

  return (
    <div
      onKeyDown={onKeyDown}
      className={`pointer-events-none fixed inset-0 m-[10px] flex items-end gap-3 *:pointer-events-auto xs:mr-(--hermine-spacing-right,24px) ${LOCATIONS[settings.location] ?? LOCATIONS.bottom}`}
      style={
        {
          "--hermine-spacing-top": inPx(settings.spacingTop),
          "--hermine-spacing-right": inPx(settings.spacingRight),
          "--hermine-spacing-bottom": inPx(settings.spacingBottom),
        } as CSSProperties
      }
    >
      {isOpen && (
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
      )}
      {showsTeaser && (
        <Teaser
          settings={settings}
          image={image}
          name={title}
          onOpen={open}
          onDismiss={dismissTeaser}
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
