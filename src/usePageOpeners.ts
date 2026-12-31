import { useEffect } from "react";

const PARAMETER = "hermine_chat_open=";

/** Lets the page open the chat, with a link to itself or with classes on its elements. */
export function usePageOpeners(open: () => void, toggle: () => void) {
  // After every render, as in version 1: a single page app can have changed the
  // address since the last one. The first run removes the parameter.
  useEffect(() => {
    const { search, href } = window.location;
    const parameters = search.slice(1).split("&");
    const others = parameters.filter((it) => !it.startsWith(PARAMETER));
    if (others.length === parameters.length) return;
    // Not with URLSearchParams, which writes the other parameters in its own way.
    const rest = others.length > 0 ? `?${others.join("&")}` : "";
    window.history.replaceState(
      window.history.state,
      "",
      href.replace(search, () => rest),
    );
    open();
  });

  // On the document, because the page can add its elements later.
  useEffect(() => {
    const onClick = ({ target }: MouseEvent) => {
      if (!(target instanceof Element)) return;
      if (target.closest(".hermine-chat-opener")) open();
      else if (target.closest(".hermine-chat-toggler")) toggle();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  });
}
