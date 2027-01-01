import {
  Activity,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { loadAgent, loadOrCreateConversation } from "../api";
import type { WidgetSettings } from "../settings";
import { useConsent } from "../useConsent";
import { useLoaded } from "../useLoaded";
import { usePageOpeners } from "../usePageOpeners";
import { ChatWindow } from "./ChatWindow";
import { CrashedWindow, CrashGuard } from "./CrashGuard";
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

/** The breakpoint md. Below it, the chat fills the screen. */
const WIDE = "(min-width: 768px)";
const isWide = () => matchMedia(WIDE).matches;
const onWidth = (listener: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/**
 * Before and behind a chat that covers the page: leads whoever leaves it with Tab to its
 * other end. The order is left to the browser, Safari skips links.
 */
const FocusGuard = ({
  chat,
  other,
}: {
  chat: RefObject<HTMLElement | null>;
  /** The control at the other end. */
  other: 0 | -1;
}) => (
  <span
    tabIndex={0}
    className="fixed"
    onFocus={({ relatedTarget }) => {
      const { current } = chat;
      const controls = [
        ...current!.querySelectorAll<HTMLElement>(":is(a, button):not([inert] *)"),
      ];
      // Whoever comes from the page starts at the beginning.
      (current!.contains(relatedTarget) ? controls.at(other) : current)?.focus();
    }}
  />
);

/** Not if the page hides the widget or has taken it away. */
const isVisible = (element: HTMLElement) =>
  element.getClientRects().length > 0 &&
  getComputedStyle(element).visibility === "visible";
const LOOK_MS = 1000;

const stopPropagation = (event: KeyboardEvent) => event.stopPropagation();

/** What the widget puts at the edge of the page. The page stays usable between the parts. */
export function Widget({
  settings,
  onColour,
}: {
  settings: WidgetSettings;
  /** Set if the page names no action colour. Gets the one of the account, if it has one. */
  onColour?: (colour: string) => void;
}) {
  /** Not set until the first opening. */
  const [view, setView] = useState<"closed" | "window" | "fullScreen">();
  const [showsTeaser, setShowsTeaser] = useState(() => wantsTeaser(settings));
  const launcher = useRef<HTMLButtonElement>(null);
  const chatWindow = useRef<HTMLDivElement>(null);
  const isOpen = view === "window" || view === "fullScreen";
  const wide = useSyncExternalStore(onWidth, isWide);
  /** Nobody may get lost in a page that cannot be seen. */
  const covers = isOpen && (view === "fullScreen" || !wide);
  const agent = useLoaded(
    isOpen || showsTeaser || settings.floatingButtonIcon === "image" || !!onColour,
    () => loadAgent(settings),
  );
  const consent = useConsent(settings, agent.value?.privacyDisclaimer);
  // Creating it stores data of the visitor on the server.
  const chat = useLoaded(isOpen && consent.accepted, (left) =>
    loadOrCreateConversation(settings, left, consent.isAccepted),
  );
  const image = agent.value?.imageUrl;
  const colour = agent.value?.actionColor;
  useLayoutEffect(() => {
    if (colour) onColour?.(colour);
  }, [colour, onColour]);
  const title = settings.chatTitle || agent.value?.agentName || "Chat";

  const dismissTeaser = () => {
    setShowsTeaser(false);
    try {
      sessionStorage.setItem(TEASER_DISMISSED, "true");
    } catch {
      // Then it comes back with the next page.
    }
  };
  const open = () => {
    // The page has taken the widget away, but not what opens it.
    if (!launcher.current?.isConnected) return;
    if (showsTeaser) dismissTeaser();
    if (!isOpen) {
      consent.check();
      setView("window");
    }
    // The picture may have failed long ago, with the page.
    if (agent.status === "failed") agent.tryAgain();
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

  useEffect(() => {
    if (!isOpen) return;
    const look = () => isVisible(chatWindow.current!);
    /** In a row. A page can show the widget only later, for example after its cookie banner. */
    let missed = look() ? 0 : Infinity;
    // Nobody could end a call or a recording. An observer sleeps while the tab is in the
    // background.
    const timer = setInterval(() => {
      missed = look() ? 0 : missed + 1;
      // Not the first time, a page can hide the widget for a moment.
      if (missed === 2) close();
    }, LOOK_MS);
    return () => clearInterval(timer);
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
      {covers && <FocusGuard chat={chatWindow} other={-1} />}
      {view && (
        // Keeps the text in the field and the answer so far while the chat is closed.
        <Activity mode={isOpen ? "visible" : "hidden"}>
          <CrashGuard
            fallback={(reset) => (
              <CrashedWindow
                ref={chatWindow}
                settings={settings}
                title={title}
                fullScreen={view === "fullScreen"}
                covers={covers}
                onTryAgain={() => {
                  // The same data would crash it again.
                  flushSync(() => {
                    agent.forget();
                    chat.forget();
                    reset();
                  });
                  chatWindow.current?.focus();
                }}
                onClose={close}
              />
            )}
          >
            <ChatWindow
              ref={chatWindow}
              settings={settings}
              title={title}
              agent={agent}
              consent={consent}
              chat={chat}
              fullScreen={view === "fullScreen"}
              covers={covers}
              onFullScreen={() =>
                setView(view === "fullScreen" ? "window" : "fullScreen")
              }
              onClose={close}
            />
          </CrashGuard>
        </Activity>
      )}
      {covers && <FocusGuard chat={chatWindow} other={0} />}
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
        className={covers ? "invisible" : ""}
      />
    </div>
  );
}
