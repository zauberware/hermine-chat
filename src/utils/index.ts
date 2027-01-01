import { language } from "../translations";

export const createFetchConfig = (
  agentSlug: string,
  accountId: string,
): RequestInit => {
  const headers = new Headers();
  headers.append("X-Agent-Slug", agentSlug);
  headers.append("X-Account-Id", accountId);
  headers.append("Accept", "application/json");
  headers.append("Content-Type", "application/json");
  // Not as ?locale=, which the server saves as the language of whoever is signed in there.
  headers.append("Accept-Language", language());

  return {
    method: "GET",
    headers,
  };
};
