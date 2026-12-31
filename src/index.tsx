import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Launcher } from "./components/Launcher";
// With .js, or TypeScript projects with "nodenext" do not find our types.
import { adoptSettings, type ISettings } from "./settings.js";
import { actionColourTokens } from "./styles/actionColour";
import { loadFonts } from "./styles/fonts";
import { createWidgetStyles } from "./styles/widgetStyles";
import { startErrorReporting } from "./utils/errorReporting";

export type { ISettings };

function mount(given: ISettings) {
  const { settings, actionColours, unused } = adoptSettings(given);
  if (unused.length > 0) {
    console.info(
      `HermineChat: settings without effect in version 2: ${unused.join(", ")}.`
    );
  }

  const host = document.createElement("div");
  host.id = "hermine-chat-container";
  host.className = "hermine-chat-container";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [createWidgetStyles()];
  loadFonts();

  document.body.append(host);
  // Read outside of the wrapper, whose own variables would answer for a var() of the page.
  const probe = shadow.appendChild(document.createElement("span"));
  const tokens = actionColourTokens(actionColours, probe);
  probe.remove();

  const root = shadow.appendChild(document.createElement("div"));
  root.className = "widget-root";
  for (const [name, value] of Object.entries(tokens)) {
    root.style.setProperty(name, value);
  }
  createRoot(root).render(
    <StrictMode>
      <Launcher settings={settings} />
    </StrictMode>
  );
}

export const HermineChat = (settings: ISettings) => {
  startErrorReporting();
  try {
    mount(settings);
  } catch (error) {
    // The page goes on without the widget, for example in a browser that is too old.
    console.error("HermineChat: the widget could not start.", error);
  }
};

declare global {
  interface Window {
    HermineChat: typeof HermineChat;
  }
}
window.HermineChat = HermineChat;

export default HermineChat;
