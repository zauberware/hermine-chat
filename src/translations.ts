const de = {
  aiNotice: "Die Antworten erstellt eine KI, sie können Fehler enthalten.",
  answerBusy:
    "Gerade werden sehr viele Fragen gestellt. Bitte versuchen Sie es in ein paar Minuten erneut.",
  answerFailed: "Die Antwort konnte nicht erstellt werden.",
  answering: "Antwort wird erstellt …",
  answerLimit:
    "Der Chat kann zurzeit keine weiteren Fragen beantworten. Bitte nutzen Sie die Kontaktmöglichkeiten auf dieser Website oder versuchen Sie es an einem anderen Tag.",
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
  loadFailed:
    "Der Chat konnte nicht geladen werden. Bitte versuchen Sie es in ein paar Minuten erneut.",
  loading: "Chat wird geladen …",
  message: "Nachricht",
  messagePlaceholder: "Nachricht eingeben …",
  messages: "Unterhaltung",
  newConversation: "Neue Unterhaltung",
  noticeTitle: "Datenschutzhinweis",
  openInNewTab: "Chat in neuem Tab öffnen",
  privacy: "Datenschutz",
  regenerate: "Antwort neu erzeugen",
  regenerateFailed:
    "Die Antwort konnte nicht neu erzeugt werden. Bitte stellen Sie Ihre Frage noch einmal.",
  scrollToEnd: "Zum Ende springen",
  send: "Senden",
  sendFailed:
    "Ihre Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
  showNotice: "Datenschutzhinweis anzeigen",
  stop: "Antwort anhalten",
  stopFailed: "Die Antwort konnte nicht angehalten werden.",
  teaserSubText: "Klicken Sie hier, um zu chatten",
  teaserText: "Hallo!",
  tooManyRequests:
    "Gerade kommen zu viele Anfragen auf einmal. Bitte warten Sie eine Minute und versuchen Sie es dann erneut.",
  tryAgain: "Erneut versuchen",
  unreachable:
    "Der Chat ist gerade nicht erreichbar. Bitte prüfen Sie Ihre Internetverbindung oder versuchen Sie es in ein paar Minuten erneut.",
};

const en: typeof de = {
  aiNotice: "The answers are written by an AI. They can contain mistakes.",
  answerBusy:
    "A lot of questions are being asked right now. Please try again in a few minutes.",
  answerFailed: "The answer could not be created.",
  answering: "Writing an answer …",
  answerLimit:
    "The chat cannot answer any more questions for now. Please use the contact options on this website or try again another day.",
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
  loadFailed: "The chat could not be loaded. Please try again in a few minutes.",
  loading: "Loading chat …",
  message: "Message",
  messagePlaceholder: "Type a message …",
  messages: "Conversation",
  newConversation: "New conversation",
  noticeTitle: "Privacy notice",
  openInNewTab: "Open chat in a new tab",
  privacy: "Data privacy",
  regenerate: "Create a new answer",
  regenerateFailed:
    "The answer could not be created again. Please ask your question once more.",
  scrollToEnd: "Jump to the end",
  send: "Send",
  sendFailed: "Your message could not be sent. Please try again.",
  showNotice: "Show privacy notice",
  stop: "Stop the answer",
  stopFailed: "The answer could not be stopped.",
  teaserSubText: "Click here to chat",
  teaserText: "Hello!",
  tooManyRequests:
    "Too many requests are coming in at once. Please wait a minute and then try again.",
  tryAgain: "Try again",
  unreachable:
    "The chat cannot be reached right now. Please check your internet connection or try again in a few minutes.",
};

/**
 * German where the browser is, English for everybody else, as in version 1.
 * Elements with these texts need it as their `lang`, the page can have another one.
 */
export const language = () => (/^de\b/i.test(navigator.language) ? "de" : "en");

export const t = (key: keyof typeof de) => ({ de, en })[language()][key];
