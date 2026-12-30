import jakarta from "@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?inline";
import onest from "@fontsource-variable/onest/files/onest-latin-wght-normal.woff2?inline";

/**
 * A font declared only in a shadow root is not loaded, so it goes to the document.
 * As bytes, because many content security policies refuse fonts from data: URLs.
 */
export function loadFonts() {
  for (const [family, url] of [
    ["Onest Variable", onest],
    ["Plus Jakarta Sans Variable", jakarta],
  ]) {
    const bytes = Uint8Array.from(atob(url.split(",")[1]), (character) => character.charCodeAt(0));
    document.fonts.add(new FontFace(family, bytes, { weight: "300 700" }));
  }
}
