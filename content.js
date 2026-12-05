(() => {
  if (window.__GNOMEAI_CONTENT_LOADED__) return;
  window.__GNOMEAI_CONTENT_LOADED__ = true;

  const MAX_CHARS = 45000;

  function cleanText(value) {
    return (value || "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }

  function extractPage() {
    const selection = window.getSelection()?.toString().trim() || "";
    const description =
      document.querySelector('meta[name="description"]')?.content?.trim() ||
      document.querySelector('meta[property="og:description"]')?.content?.trim() ||
      "";

    const candidates = [
      document.querySelector("article"),
      document.querySelector("main"),
      document.querySelector('[role="main"]'),
      document.body
    ].filter(Boolean);

    const source =
      candidates.sort(
        (left, right) =>
          (right.innerText?.length || 0) - (left.innerText?.length || 0)
      )[0] || document.body;

    const clone = source.cloneNode(true);
    clone
      .querySelectorAll(
        "script, style, noscript, svg, canvas, nav, footer, aside, form, " +
          "button, input, select, textarea, [aria-hidden='true'], [hidden]"
      )
      .forEach((node) => node.remove());

    const text = cleanText(clone.innerText || clone.textContent || "").slice(
      0,
      MAX_CHARS
    );

    return {
      title: document.title || location.hostname,
      url: location.href,
      description,
      text,
      selection
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "GNOMEAI_EXTRACT_PAGE") {
      try {
        sendResponse(extractPage());
      } catch (error) {
        sendResponse({
          title: document.title,
          url: location.href,
          text: "",
          selection: "",
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    return false;
  });
})();
