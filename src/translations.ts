const de = {
  callAgent: "Anrufen",
  closeChat: "Chat schließen",
  dismissTeaser: "Hinweis ausblenden",
  exitFullScreen: "Vollbild beenden",
  fullScreen: "Vollbild",
  loadFailed: "Der Chat konnte nicht geladen werden.",
  loading: "Chat wird geladen …",
  newConversation: "Neue Unterhaltung",
  openInNewTab: "Unterhaltung in neuem Tab öffnen",
  teaserSubText: "Klicken Sie hier, um zu chatten",
  teaserText: "Hallo!",
  tryAgain: "Erneut versuchen",
};

const en: typeof de = {
  callAgent: "Call",
  closeChat: "Close chat",
  dismissTeaser: "Hide this message",
  exitFullScreen: "Exit full screen",
  fullScreen: "Full screen",
  loadFailed: "The chat could not be loaded.",
  loading: "Loading chat …",
  newConversation: "New conversation",
  openInNewTab: "Open conversation in a new tab",
  teaserSubText: "Click here to chat",
  teaserText: "Hello!",
  tryAgain: "Try again",
};

/** German where the browser is, English for everybody else, as in version 1. */
export const t = (key: keyof typeof de) =>
  (/^de\b/i.test(navigator.language) ? de : en)[key];
