import { language, t } from "../translations";

/** The assistant is at work and has written nothing yet. */
export const TypingIndicator = () => (
  <p
    role="status"
    lang={language()}
    className="flex items-center gap-1.5 text-muted-foreground"
  >
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className="size-5 origin-[30%_75%] fill-primary-text stroke-primary-text motion-safe:animate-wand"
    >
      <path d="M4 20 16 8" strokeWidth="2.6" strokeLinecap="round" />
      <path
        stroke="none"
        d="M19 2.2 20.25 5.05 23.1 6.3 20.25 7.55 19 10.4 17.75 7.55 14.9 6.3 17.75 5.05Z"
      />
    </svg>
    {t("answering")}
  </p>
);
