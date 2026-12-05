const SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";

export async function braveSearch(query, apiKey) {
  if (!apiKey?.trim()) throw new Error("Brave Search API key is missing.");

  const url = new URL(SEARCH_ENDPOINT);
  url.searchParams.set("q", query.trim());
  url.searchParams.set("count", "6");
  url.searchParams.set("safesearch", "moderate");
  url.searchParams.set("text_decorations", "false");

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey.trim()
    }
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("The Brave Search API key is invalid.");
    }
    throw new Error(`Brave Search returned HTTP ${response.status}.`);
  }

  const data = await response.json();
  return (data.web?.results || []).slice(0, 6).map((result) => ({
    title: result.title || result.url,
    description: result.description || "",
    url: result.url,
    age: result.age || ""
  }));
}
