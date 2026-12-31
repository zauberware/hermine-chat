import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Widget } from "./components/Widget";
// With .js, or TypeScript projects with "nodenext" do not find our types.
import { adoptSettings, type ISettings, type WidgetSettings } from "./settings.js";
import { actionColourTokens } from "./styles/actionColour";
import { loadFonts } from "./styles/fonts";
import { createWidgetStyles } from "./styles/widgetStyles";
import { startErrorReporting } from "./utils/errorReporting";

export type { ISettings };

const ID = "hermine-chat-container";
/** A page that only moves the widget has put it back by then. */
const MOVING_MS = 1000;
/** Removes the widget before, if there was one. */
let removeLast: (() => void) | undefined;

/** Dark on request, with `auto` as long as the system of the visitor is dark. */
function followTheme(root: HTMLElement, theme: WidgetSettings["theme"]) {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const dark = theme === "dark" || (theme === "auto" && system.matches);
    root.classList.toggle("dark", dark);
    // For scrollbars. Not in the stylesheet, Tailwind adds variables of its own to it there.
    root.style.colorScheme = dark ? "dark" : "light";
  };
  apply();
  system.addEventListener("change", apply);
  return () => system.removeEventListener("change", apply);
}

/** Calls back once the page has taken the element away, also with something around it. */
function onRemoval(element: HTMLElement, callback: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    clearTimeout(timer);
    if (element.isConnected) watch();
    else timer = setTimeout(() => (element.isConnected ? watch() : callback()), MOVING_MS);
  };
  const observer = new MutationObserver(check);
  // Not the whole page, which can change all the time.
  const watch = () => {
    observer.disconnect();
    for (let node = element.parentNode; node; node = node.parentNode) {
      observer.observe(node, { childList: true });
    }
  };
  watch();
  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
}

function mount(given: ISettings) {
  // An element of the page may have the same id, it has no shadow root.
  const sameId = Array.from(document.querySelectorAll(`#${ID}`));
  if (sameId.some(({ shadowRoot }) => shadowRoot)) {
    console.warn("HermineChat: already on this page, the second call is ignored.");
    return undefined;
  }
  // The page has replaced its content just now, for example with Turbo.
  removeLast?.();

  const { settings, actionColours, unused } = adoptSettings(given);
  if (unused.length > 0) {
    console.info(
      `HermineChat: settings without effect in version 2: ${unused.join(", ")}.`,
    );
  }

  const host = document.createElement("div");
  host.id = ID;
  host.className = ID;
  // Not rendered. Without it, a rule of the page for div:empty would hide the widget.
  host.textContent = " ";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [createWidgetStyles()];
  loadFonts();

  document.body.append(host);
  const tokens = actionColourTokens(actionColours, shadow);
  const root = shadow.appendChild(document.createElement("div"));
  root.className = "widget-root";
  for (const [name, value] of Object.entries(tokens)) {
    root.style.setProperty(name, value);
  }
  const unfollowTheme = followTheme(root, settings.theme);
  const reactRoot = createRoot(root);
  const remove = () => {
    unwatch();
    reactRoot.unmount();
    unfollowTheme();
    host.remove();
    // The page can put it back. It must not look like a widget then.
    host.removeAttribute("id");
  };
  // Otherwise a call would go on without a button to hang up.
  const unwatch = onRemoval(host, remove);
  removeLast = remove;
  reactRoot.render(
    <StrictMode>
      <Widget settings={settings} />
    </StrictMode>,
  );
  return remove;
}

/** Returns how to remove the widget again. Nothing if it did not start or is there already. */
export const HermineChat = (settings: ISettings): (() => void) | undefined => {
  startErrorReporting();
  try {
    return mount(settings);
  } catch (error) {
    // The page goes on without the widget, for example in a browser that is too old.
    console.error("HermineChat: the widget could not start.", error);
    return undefined;
  }
};

declare global {
  interface Window {
    HermineChat: typeof HermineChat;
  }
}
window.HermineChat = HermineChat;

export default HermineChat;
