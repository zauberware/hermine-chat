import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import FloatingContainer from "./components/floatingContainer";
import SettingsContextProvider, { ISettings } from "./context";
import "./styles.css";
import "./utils/i18n";
import { startErrorReporting } from "./utils/errorReporting";

const HermineChat = (settings: ISettings) => {
  startErrorReporting();
  const defaultSettings = {
    location: "bottom",
    target: "https://app.hermine.ai",
    buttonColor: "white",
    buttonBackgroundColor: "#6B7280",
    floatingButtonBackgroundColor: "#6B7280",
    floatingButtonIconColor: "white",
    messageColor: "white",
    messageBackgroundColor: "#6B7280",
    aiMessageBackgroundColor: "#F3F4F6",
    aiMessageTextColor: "#374151",
    messageTextColor: "#374151",
    chatBackgroundColor: "white",
    chatTitleColor: "#1F2937",
    chatSubTitleColor: "#6B7280",
    chatDescriptionColor: "#6B7280",
    shadow: "large" as const,
    fullScreenEnabled: true,
  };
  const mergedSettings = {
    ...defaultSettings,
    ...settings,
  } as ISettings;

  try {
    const div = document.createElement("div");
    div.id = "hermine-chat-container";
    div.className = "hermine-chat-container";
    document.body.appendChild(div);
    const root = createRoot(div);
    root.render(
      <StrictMode>
        <SettingsContextProvider settings={mergedSettings}>
          <FloatingContainer />
        </SettingsContextProvider>
      </StrictMode>
    );
  } catch {
    console.error(
      "Could not mount react component. Add an element with id 'hermine-chat-container'."
    );
  }
};

declare const window: any;
window.HermineChat = HermineChat;

export { HermineChat };
export default HermineChat;
