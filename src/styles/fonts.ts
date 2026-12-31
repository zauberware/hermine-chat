import onest from "@fontsource-variable/onest/files/onest-latin-wght-normal.woff2?inline";
import jakarta from "@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?inline";

let loaded = false;

/**
 * A font declared only in a shadow root is not loaded, so it goes to the document,
 * under a name of our own that no font of the page has.
 * As bytes, because many content security policies refuse fonts from data: URLs.
 */
export function loadFonts() {
  if (loaded) return;
  loaded = true;
  for (const [family, url] of [
    ["Hermine Onest", onest],
    ["Hermine Plus Jakarta Sans", jakarta],
  ]) {
    const bytes = Uint8Array.from(atob(url.split(",")[1]), (character) =>
      character.charCodeAt(0),
    );
    document.fonts.add(new FontFace(family, bytes, { weight: "300 700" }));
  }
}
