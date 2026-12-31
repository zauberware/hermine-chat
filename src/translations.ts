const de = {
  aiNotice: "Die Antworten erstellt eine KI, sie können Fehler enthalten.",
  answerFailed:
    "Die Antwort konnte nicht erstellt werden. Bitte stellen Sie Ihre Frage noch einmal.",
  answering: "Antwort wird erstellt …",
  callAgent: "Anrufen",
  cancel: "Abbrechen",
  close: "Schließen",
  closeChat: "Chat schließen",
  consentAccept: "Akzeptieren und loslegen",
  consentTitle: "Bevor Sie fragen",
  copyId: "Chat-Kennung kopieren",
  deleteChat: "Chat endgültig löschen",
  deleteConfirm: "Endgültig löschen",
  deleted: "Ihr Chat wurde endgültig gelöscht.",
  deleteFailed:
    "Der Chat konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.",
  deleteText:
    "Der Chat wird mit allen Nachrichten und Dateien auf dem Server gelöscht. Das lässt sich nicht rückgängig machen.",
  deleteTitle: "Chat endgültig löschen?",
  deleting: "Wird gelöscht …",
  dismissTeaser: "Hinweis ausblenden",
  examples: "Beispielfragen",
  exitFullScreen: "Vollbild beenden",
  export: "Meine Daten herunterladen",
  exported: "Ihre Daten wurden heruntergeladen.",
  exportFailed:
    "Ihre Daten konnten nicht heruntergeladen werden. Bitte versuchen Sie es erneut.",
  exporting: "Ihre Daten werden zusammengestellt …",
  fullScreen: "Vollbild",
  gone:
    "Der bisherige Chat ist auf dem Server nicht mehr vorhanden oder nicht mehr erreichbar.",
  idCopied:
    "Chat-Kennung kopiert. Geben Sie sie bei Fragen zum Datenschutz an.",
  idToCopy: "Ihre Chat-Kennung, bitte kopieren:",
  loadFailed: "Der Chat konnte nicht geladen werden.",
  loading: "Chat wird geladen …",
  message: "Nachricht",
  messagePlaceholder: "Nachricht eingeben …",
  messages: "Unterhaltung",
  newConversation: "Neue Unterhaltung",
  noticeTitle: "Datenschutzhinweis",
  openInNewTab: "Chat in neuem Tab öffnen",
  privacy: "Datenschutz",
  scrollToEnd: "Zum Ende springen",
  send: "Senden",
  sendFailed:
    "Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
  showNotice: "Datenschutzhinweis anzeigen",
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
  cancel: "Cancel",
  close: "Close",
  closeChat: "Close chat",
  consentAccept: "Accept and start",
  consentTitle: "Before you ask",
  copyId: "Copy chat ID",
  deleteChat: "Delete chat permanently",
  deleteConfirm: "Delete permanently",
  deleted: "Your chat has been permanently deleted.",
  deleteFailed: "The chat could not be deleted. Please try again.",
  deleteText:
    "The chat will be deleted on the server with all messages and files. This cannot be undone.",
  deleteTitle: "Delete chat permanently?",
  deleting: "Deleting …",
  dismissTeaser: "Hide this message",
  examples: "Example questions",
  exitFullScreen: "Exit full screen",
  export: "Download my data",
  exported: "Your data has been downloaded.",
  exportFailed: "Your data could not be downloaded. Please try again.",
  exporting: "Collecting your data …",
  fullScreen: "Full screen",
  gone: "The previous chat no longer exists on the server or can no longer be reached.",
  idCopied: "Chat ID copied. Include it when you ask about data privacy.",
  idToCopy: "Your chat ID, please copy it:",
  loadFailed: "The chat could not be loaded.",
  loading: "Loading chat …",
  message: "Message",
  messagePlaceholder: "Type a message …",
  messages: "Conversation",
  newConversation: "New conversation",
  noticeTitle: "Privacy notice",
  openInNewTab: "Open chat in a new tab",
  privacy: "Data privacy",
  scrollToEnd: "Jump to the end",
  send: "Send",
  sendFailed: "Your message could not be sent. Please try again.",
  showNotice: "Show privacy notice",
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
