import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Widget } from "./components/Widget";
// With .js, or TypeScript projects with "nodenext" do not find our types.
import { adoptSettings, type ISettings, type WidgetSettings } from "./settings.js";
import { actionColourTokens } from "./styles/actionColour";
import { loadFonts } from "./styles/fonts";
import { createWidgetStyles } from "./styles/widgetStyles";
import { captureCrash, startErrorReporting } from "./utils/errorReporting";
import { chooseLanguage } from "./translations";

export type { ISettings };

const ID = "hermine-chat-container";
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

/** By default, React raises an error in the page or writes the text of the error, which can name the chat. */
const onCrash = (error: unknown) => {
  captureCrash(error);
  console.error("HermineChat: the chat has crashed.", error instanceof Error ? error.name : "");
};

function mount(given: ISettings) {
  // An element of the page may have the same id, it has no shadow root.
  const sameId = Array.from(document.querySelectorAll(`#${ID}`));
  if (sameId.some(({ shadowRoot }) => shadowRoot)) {
    console.warn("HermineChat: already on this page, the second call is ignored.");
    return () => {};
  }
  // The page has replaced its content since, for example with Turbo.
  removeLast?.();

  const { settings, actionColours, unused } = adoptSettings(given);
  if (unused.length > 0) {
    console.info(
      `HermineChat: settings without effect in version 2: ${unused.join(", ")}.`,
    );
  }

  chooseLanguage(settings.language);

  const host = document.createElement("div");
  host.id = ID;
  host.className = ID;
  // Not rendered. Without it, a rule of the page for div:empty would hide the widget.
  host.textContent = " ";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [createWidgetStyles()];
  loadFonts();

  document.body.append(host);
  const root = shadow.appendChild(document.createElement("div"));
  root.className = "widget-root";
  /** Returns whether one of them fits. */
  const applyColour = (colours: string[]) => {
    const tokens = Object.entries(actionColourTokens(colours, shadow));
    for (const [name, value] of tokens) root.style.setProperty(name, value);
    return tokens.length > 0;
  };
  const onColour = applyColour(actionColours)
    ? undefined
    : (colour: string) => void applyColour([colour]);
  const unfollowTheme = followTheme(root, settings.theme);
  const reactRoot = createRoot(root, { onCaughtError: onCrash, onUncaughtError: onCrash });
  const remove = () => {
    reactRoot.unmount();
    unfollowTheme();
    host.remove();
  };
  removeLast = remove;
  reactRoot.render(
    <StrictMode>
      <Widget settings={settings} onColour={onColour} />
    </StrictMode>,
  );
  return remove;
}

/** Returns how to remove the widget again. */
export const HermineChat = (settings: ISettings): (() => void) => {
  startErrorReporting();
  try {
    return mount(settings);
  } catch (error) {
    // The page goes on without the widget, for example in a browser that is too old.
    console.error("HermineChat: the widget could not start.", error);
    return () => {};
  }
};

declare global {
  interface Window {
    HermineChat: typeof HermineChat;
  }
}
window.HermineChat = HermineChat;

export default HermineChat;
