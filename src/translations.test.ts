import { afterEach, expect, it, vi } from "vitest";
import { language } from "./translations";

afterEach(() => vi.restoreAllMocks());

it.each([
  ["de", "de"],
  ["de-DE", "de"],
  ["de-AT", "de"],
  ["DE-ch", "de"],
  ["en-US", "en"],
  ["fr", "en"],
  // Delaware Indians speak "del".
  ["del", "en"],
])("takes the browser language %s as %s", (browser, expected) => {
  vi.spyOn(navigator, "language", "get").mockReturnValue(browser);
  expect(language()).toBe(expected);
});
