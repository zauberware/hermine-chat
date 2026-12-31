const de = {
  aiNotice: "Die Antworten erstellt eine KI, sie können Fehler enthalten.",
  answerFailed:
    "Die Antwort konnte nicht erstellt werden. Bitte stellen Sie Ihre Frage noch einmal.",
  answering: "Antwort wird erstellt …",
  callAgent: "Anrufen",
  closeChat: "Chat schließen",
  consentAccept: "Akzeptieren und loslegen",
  consentTitle: "Bevor Sie fragen",
  dismissTeaser: "Hinweis ausblenden",
  examples: "Beispielfragen",
  exitFullScreen: "Vollbild beenden",
  fullScreen: "Vollbild",
  loadFailed: "Der Chat konnte nicht geladen werden.",
  loading: "Chat wird geladen …",
  message: "Nachricht",
  messagePlaceholder: "Nachricht eingeben …",
  messages: "Unterhaltung",
  newConversation: "Neue Unterhaltung",
  openInNewTab: "Chat in neuem Tab öffnen",
  scrollToEnd: "Zum Ende springen",
  send: "Senden",
  sendFailed:
    "Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
  stop: "Antwort anhalten",
  stopFailed: "Die Antwort konnte nicht angehalten werden.",
  teaserSubText: "Klicken Sie hier, um zu chatten",
  teaserText: "Hallo!",
  tryAgain: "Erneut versuchen",
};

const en: typeof de = {
  aiNotice: "The answers are written by an AI. They can contain mistakes.",
  answerFailed:
    "The answer could not be created. Please ask your question again.",
  answering: "Writing an answer …",
  callAgent: "Call",
  closeChat: "Close chat",
  consentAccept: "Accept and start",
  consentTitle: "Before you ask",
  dismissTeaser: "Hide this message",
  examples: "Example questions",
  exitFullScreen: "Exit full screen",
  fullScreen: "Full screen",
  loadFailed: "The chat could not be loaded.",
  loading: "Loading chat …",
  message: "Message",
  messagePlaceholder: "Type a message …",
  messages: "Conversation",
  newConversation: "New conversation",
  openInNewTab: "Open chat in a new tab",
  scrollToEnd: "Jump to the end",
  send: "Send",
  sendFailed: "Your message could not be sent. Please try again.",
  stop: "Stop the answer",
  stopFailed: "The answer could not be stopped.",
  teaserSubText: "Click here to chat",
  teaserText: "Hello!",
  tryAgain: "Try again",
};

/**
 * German where the browser is, English for everybody else, as in version 1.
 * Elements with these texts need it as their `lang`, the page can have another one.
 */
export const language = () => (/^de\b/i.test(navigator.language) ? "de" : "en");

export const t = (key: keyof typeof de) => ({ de, en })[language()][key];
