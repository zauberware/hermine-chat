import { useEffect } from "react";

const PARAMETER = "hermine_chat_open=";

/** Lets a page open the chat, with a link to it or with classes on its elements. */
export function usePageOpeners(open: () => void, toggle: () => void) {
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
    // Once, with the page. Later, the render that closes the chat would open it again.
  }, []);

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
