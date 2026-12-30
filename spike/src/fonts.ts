import jakarta from "@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?inline";
import onest from "@fontsource-variable/onest/files/onest-latin-wght-normal.woff2?inline";

/** A font declared only in a shadow root is not loaded, so it goes to the document. */
export function loadFonts() {
  for (const [family, url] of [
    ["Onest Variable", onest],
    ["Plus Jakarta Sans Variable", jakarta],
  ]) {
    document.fonts.add(new FontFace(family, `url(${url})`, { weight: "300 700" }));
  }
}
