import {
  DEFAULT_PROVIDER,
  PROVIDERS,
  getProvider,
  providerOptions
} from "./providers.js";

const DEFAULT_SETTINGS = {
  provider_type: DEFAULT_PROVIDER,
  model: getProvider(DEFAULT_PROVIDER).model,
  provider_url: getProvider(DEFAULT_PROVIDER).baseUrl,
  provider_api_keys: {},
  provider_configs: {},
  brave_api_key: "",
  theme: "system",
  web_search: false,
  page_context: true
};

const STORAGE_KEYS = ["gnomeai_chats", "gnomeai_active_chat", ...Object.keys(DEFAULT_SETTINGS)];
const $ = (id) => document.getElementById(id);
const searchParams = new URLSearchParams(location.search);
const isOverlay = searchParams.get("overlay") === "1";
const isWindowMode = searchParams.get("window") === "1";
const elements = {
  welcome: $("welcome"),
  thread: $("thread"),
  mainScroll: $("mainScroll"),
  prompt: $("promptInput"),
  send: $("sendButton"),
  stop: $("stopButton"),
  webToggle: $("webToggle"),
  contextToggle: $("contextToggle"),
  activePageTitle: $("activePageTitle"),
  tabPickerWrap: $("tabPickerWrap"),
  tabPickerButton: $("tabPickerButton"),
  tabPickerTitle: $("tabPickerTitle"),
  tabPickerPopover: $("tabPickerPopover"),
  tabPickerList: $("tabPickerList"),
  refreshTabsButton: $("refreshTabsButton"),
  composerContextButton: $("composerContextButton"),
  composerContextTitle: $("composerContextTitle"),
  modelBadge: $("modelBadge"),
  brandSubtitle: $("brandSubtitle"),
  historyDrawer: $("historyDrawer"),
  historyScrim: $("historyScrim"),
  historyList: $("historyList"),
  historySearch: $("historySearch"),
  fileInput: $("fileInput"),
  attachmentChip: $("attachmentChip"),
  attachmentName: $("attachmentName"),
  notice: $("notice"),
  statusText: $("statusText"),
  statusPrivacy: $("statusPrivacy"),
  settingsDialog: $("settingsDialog"),
  settingsForm: $("settingsForm"),
  modelSelect: $("modelSelect"),
  modelInput: $("modelInput"),
  providerSelect: $("providerSelect"),
  providerUrl: $("providerUrl"),
  providerApiKey: $("providerApiKey"),
  braveKey: $("braveKey"),
  toast: $("toast")
};

const state = {
  chats: {},
  activeChatId: null,
  settings: { ...DEFAULT_SETTINGS },
  page: { id: null, title: "Current page", url: "", readable: false },
  includePage: DEFAULT_SETTINGS.page_context,
  webSearch: DEFAULT_SETTINGS.web_search,
  pendingFile: null,
  streaming: false,
  streamMessageId: null,
  streamQueue: "",
  streamRawContent: "",
  streamDonePending: false,
  streamFinishOptions: null,
  streamTimer: null,
  port: null,
  dialogTheme: DEFAULT_SETTINGS.theme,
  historyQuery: "",
  toastTimer: null,
  deleteUndo: null,
  renderQueued: false
  ,
  formProviderId: DEFAULT_PROVIDER,
  openTabs: []
};

function storageGet(defaults = {}) {
  return new Promise((resolve) => chrome.storage.local.get(defaults, resolve));
}

function storageSet(values) {
  return new Promise((resolve) => chrome.storage.local.set(values, resolve));
}

function syncStorageGet(defaults = {}) {
  return new Promise((resolve) => chrome.storage.sync.get(defaults, resolve));
}

function syncStorageSet(values) {
  return new Promise((resolve) => chrome.storage.sync.set(values, resolve));
}

function uid(prefix = "id") {
  return `${prefix}_${crypto.randomUUID()}`;
}

function truncate(value, length) {
  const text = (value || "").replace(/\s+/g, " ").trim();
  return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;
}

function formatRelativeTime(timestamp) {
  const date = new Date(timestamp);
  const delta = Date.now() - timestamp;
  if (delta < 60_000) return "acum";
  if (delta < 3_600_000) return `${Math.max(1, Math.floor(delta / 60_000))} min`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} h`;
  if (delta < 172_800_000) return "ieri";
  return date.toLocaleDateString("ro-RO", { day: "numeric", month: "short" });
}

function currentChat() {
  return state.activeChatId ? state.chats[state.activeChatId] || null : null;
}

async function saveChats() {
  await storageSet({
    gnomeai_chats: state.chats,
    gnomeai_active_chat: state.activeChatId
  });
}

function ensureChat() {
  if (state.activeChatId && state.chats[state.activeChatId]) {
    return state.chats[state.activeChatId];
  }
  const id = uid("chat");
  const chat = {
    id,
    title: "New chat",
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  state.chats[id] = chat;
  state.activeChatId = id;
  return chat;
}

function applyTheme(theme) {
  const selectedTheme = theme || "system";
  const resolved =
    selectedTheme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : selectedTheme;
  document.body.dataset.theme = resolved;
  updateThemeButtons();
}

function updateThemeButtons() {
  document.querySelectorAll("[data-theme-value]").forEach((button) => {
    const selected = button.dataset.themeValue === state.dialogTheme;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

function updateConnectionLabels() {
  const provider = getProvider(state.settings.provider_type);
  const model = truncate(state.settings.model, 18) || "Model";
  elements.modelBadge.textContent = model;
  elements.modelBadge.title = state.settings.model;
  elements.brandSubtitle.textContent = provider.shortLabel;
  elements.statusText.textContent = `${provider.shortLabel} · ${truncate(
    state.settings.model,
    22
  )}`;
  elements.statusPrivacy.textContent = provider.requiresKey
    ? "API credentials stay in extension storage"
    : "Local provider connection";
}

function setToggleState(button, active) {
  button.classList.toggle("is-on", active);
  button.setAttribute("aria-pressed", String(active));
}

function updateComposerState() {
  elements.send.hidden = state.streaming;
  elements.stop.hidden = !state.streaming;
  elements.send.disabled = false;
  elements.prompt.disabled = false;
  setToggleState(elements.webToggle, state.webSearch);
  setToggleState(elements.contextToggle, state.includePage);
  setToggleState(elements.composerContextButton, state.includePage);
  elements.composerContextTitle.textContent =
    state.page.title || "Active page";
  elements.composerContextButton.title = state.page.readable
    ? state.includePage
      ? "Page context is included"
      : "Page context is excluded"
    : "This page cannot be read";
  elements.contextToggle.disabled = !state.page.readable;
  elements.composerContextButton.disabled = !state.page.readable;
  if (!state.page.readable) {
    elements.contextToggle.title = "This page cannot be read";
  } else {
    elements.contextToggle.title = "Include the active page in the response";
  }
}

function autosizeInput() {
  elements.prompt.style.height = "auto";
  elements.prompt.style.height = `${Math.min(elements.prompt.scrollHeight, 156)}px`;
}

function showNotice(message, tone = "warning", timeout = 6500) {
  if (!message) {
    elements.notice.hidden = true;
    return;
  }
  window.clearTimeout(showNotice.timer);
  elements.notice.textContent = message;
  elements.notice.classList.toggle("error", tone === "error");
  elements.notice.hidden = false;
  if (timeout) {
    showNotice.timer = window.setTimeout(() => {
      elements.notice.hidden = true;
    }, timeout);
  }
}

function showToast(message, actionLabel = "", action = null, duration = 5000) {
  window.clearTimeout(state.toastTimer);
  elements.toast.replaceChildren();

  const label = document.createElement("span");
  label.textContent = message;
  elements.toast.append(label);

  if (actionLabel && action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = actionLabel;
    button.addEventListener(
      "click",
      () => {
        action();
        elements.toast.hidden = true;
      },
      { once: true }
    );
    elements.toast.append(button);
  }

  elements.toast.hidden = false;
  state.toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
  }, duration);
}

async function refreshPageInfo() {
  const response = await chrome.runtime.sendMessage({
    type: "GNOMEAI_GET_TAB_INFO"
  });
  if (!response?.ok || !response.id) return;

  state.page = {
    id: response.id,
    title: response.title || "Active page",
    url: response.url || "",
    readable: Boolean(response.readable)
  };
  elements.activePageTitle.textContent = state.page.title;
  elements.activePageTitle.title = state.page.title;
  elements.tabPickerTitle.textContent = state.page.title;
  elements.tabPickerButton.title = `${state.page.title}${state.page.url ? `\n${state.page.url}` : ""}`;
  updateComposerState();
}

function isReadableTab(tab) {
  if (typeof tab?.readable === "boolean") return tab.readable;
  return Boolean(
    tab?.id &&
      tab.url &&
      !/^(chrome|edge|about|view-source|devtools|chrome-extension):/i.test(tab.url) &&
      !tab.url.startsWith("https://chromewebstore.google.com/")
  );
}

function tabLocation(tab) {
  if (!tab?.url) return "New tab";
  try {
    const url = new URL(tab.url);
    if (["http:", "https:"].includes(url.protocol)) {
      return url.hostname.replace(/^www\./, "");
    }
    if (url.protocol === "file:") return "Local file";
    return "Browser page";
  } catch {
    return "New tab";
  }
}

function setTabPickerOpen(open, focusList = false) {
  const next = Boolean(open);
  elements.tabPickerPopover.hidden = !next;
  elements.tabPickerButton.setAttribute("aria-expanded", String(next));
  if (next && focusList) {
    requestAnimationFrame(() => {
      elements.tabPickerList
        .querySelector(".tab-picker-item:not(:disabled)")
        ?.focus();
    });
  }
}

function closeTabPicker(returnFocus = false) {
  if (elements.tabPickerPopover.hidden) return;
  setTabPickerOpen(false);
  if (returnFocus) elements.tabPickerButton.focus();
}

async function refreshTabPicker() {
  let tabs = [];
  try {
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_LIST_TABS"
    });
    tabs = response?.ok && Array.isArray(response.tabs) ? response.tabs : [];
  } catch {
    tabs = [];
  }
  state.openTabs = tabs
    .filter((tab) => Number.isInteger(tab.id))
    .sort((left, right) => left.index - right.index);

  elements.tabPickerList.replaceChildren();
  if (!state.openTabs.length) {
    const empty = document.createElement("div");
    empty.className = "tab-picker-empty";
    empty.textContent = "No open tabs in this window.";
    elements.tabPickerList.append(empty);
    return;
  }

  state.openTabs.forEach((tab) => {
    const readable = isReadableTab(tab);
    const item = document.createElement("button");
    item.type = "button";
    item.className = "tab-picker-item";
    item.dataset.workingTabId = String(tab.id);
    item.disabled = !readable;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(tab.id === state.page.id));
    item.classList.toggle("is-selected", tab.id === state.page.id);

    const icon = document.createElement("span");
    icon.className = "tab-picker-item-icon";
    icon.innerHTML =
      '<svg class="icon" aria-hidden="true"><use href="#icon-tabs"></use></svg>';

    const copy = document.createElement("span");
    copy.className = "tab-picker-item-copy";
    const title = document.createElement("span");
    title.className = "tab-picker-item-title";
    title.textContent = tab.title || tab.url || "Untitled tab";
    const meta = document.createElement("span");
    meta.className = "tab-picker-item-meta";
    meta.textContent = readable
      ? tabLocation(tab)
      : `${tabLocation(tab)} · Cannot read`;
    copy.append(title, meta);

    item.append(icon, copy);
    if (tab.active) {
      const badge = document.createElement("span");
      badge.className = "tab-picker-item-badge";
      badge.textContent = "Active";
      item.append(badge);
    }
    item.title = tab.title || tab.url || "";
    elements.tabPickerList.append(item);
  });
}

async function selectWorkingTab(tabId) {
  const tab = state.openTabs.find((item) => item.id === tabId);
  if (!tab || !isReadableTab(tab)) return;
  closeTabPicker();
  try {
    if (!tab.active) {
      await chrome.tabs.update(tab.id, { active: true });
    }
    if (Number.isInteger(tab.windowId)) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    await refreshPageInfo();
  } catch {
    showNotice("That tab is no longer available.", "warning");
    refreshTabPicker();
  }
}

function createChatFromLegacy(id, messages) {
  const normalized = (Array.isArray(messages) ? messages : []).map((message) => ({
    id: uid("msg"),
    role: message.role === "ai" ? "assistant" : message.role || "assistant",
    content: message.text || message.content || "",
    display: message.text || message.content || "",
    createdAt: Number(id) || Date.now()
  }));
  const firstUser = normalized.find((message) => message.role === "user");
  return {
    id,
    title: truncate(firstUser?.content || "Conversation", 48),
    messages: normalized.filter((message) => message.content),
    createdAt: Number(id) || Date.now(),
    updatedAt: Number(id) || Date.now()
  };
}

async function loadState() {
  const [stored, synced] = await Promise.all([
    storageGet([...STORAGE_KEYS, "webgnome_chats"]),
    syncStorageGet({
      brave_api_key: "",
      provider_api_keys: {},
      provider_configs: {},
      provider_type: "",
      provider_url: "",
      model: "",
      theme: ""
    })
  ]);
  state.settings = { ...DEFAULT_SETTINGS, ...stored };
  for (const key of ["provider_type", "provider_url", "model", "theme"]) {
    if (synced[key]) state.settings[key] = synced[key];
  }
  state.settings.provider_configs = {
    ...(stored.provider_configs || {}),
    ...(synced.provider_configs || {})
  };
  state.settings.provider_api_keys = {
    ...(stored.provider_api_keys || {}),
    ...(synced.provider_api_keys || {})
  };
  if (stored.provider_url?.includes(":11434") || stored.model === "granite4:3b") {
    state.settings.provider_type = "qwen-code";
    state.settings.provider_url = DEFAULT_SETTINGS.provider_url;
    state.settings.model = DEFAULT_SETTINGS.model;
    await storageSet({
      provider_type: state.settings.provider_type,
      provider_url: state.settings.provider_url,
      model: state.settings.model
    });
  }
  state.settings.brave_api_key =
    synced.brave_api_key ||
    stored.brave_api_key ||
    state.settings.brave_api_key;
  if (!PROVIDERS[state.settings.provider_type]) {
    state.settings.provider_type = DEFAULT_PROVIDER;
  }
  state.includePage = state.settings.page_context !== false;
  state.webSearch = Boolean(state.settings.web_search);

  if (stored.gnomeai_chats && !Array.isArray(stored.gnomeai_chats)) {
    state.chats = stored.gnomeai_chats;
  } else if (stored.webgnome_chats && !Array.isArray(stored.webgnome_chats)) {
    state.chats = Object.fromEntries(
      Object.entries(stored.webgnome_chats).map(([id, messages]) => [
        id,
        createChatFromLegacy(id, messages)
      ])
    );
    await saveChats();
  }

  state.activeChatId = state.chats[stored.gnomeai_active_chat]
    ? stored.gnomeai_active_chat
    : null;
}

function groupLabel(timestamp) {
  const now = new Date();
  const date = new Date(timestamp);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (timestamp >= startToday) return "Today";
  if (timestamp >= startToday - 86_400_000) return "Yesterday";
  if (date.getFullYear() === now.getFullYear()) return "This year";
  return String(date.getFullYear());
}

function createHistoryItem(chat) {
  const item = document.createElement("div");
  item.className = `history-item${chat.id === state.activeChatId ? " is-active" : ""}`;
  item.dataset.chatId = chat.id;
  item.tabIndex = 0;
  item.setAttribute("role", "button");

  const copy = document.createElement("span");
  copy.className = "history-item-copy";
  const title = document.createElement("span");
  title.className = "history-item-title";
  title.textContent = chat.title || "Conversation";
  const meta = document.createElement("span");
  meta.className = "history-item-meta";
  meta.textContent = `${formatRelativeTime(chat.updatedAt)} · ${chat.messages.length} mesaje`;
  copy.append(title, meta);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "history-delete";
  remove.dataset.deleteChat = chat.id;
  remove.setAttribute("aria-label", "Delete conversation");
  remove.innerHTML =
    '<svg class="icon" aria-hidden="true"><use href="#icon-trash"></use></svg>';

  item.append(copy, remove);
  return item;
}

function renderHistory() {
  const query = state.historyQuery.trim().toLowerCase();
  const chats = Object.values(state.chats)
    .filter((chat) => {
      if (!query) return true;
      return (
        chat.title.toLowerCase().includes(query) ||
        chat.messages.some((message) =>
          (message.content || "").toLowerCase().includes(query)
        )
      );
    })
    .sort((left, right) => right.updatedAt - left.updatedAt);

  elements.historyList.replaceChildren();
  if (!chats.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = query
      ? "No conversations match your search."
      : "Your conversations will appear here.";
    elements.historyList.append(empty);
    return;
  }

  let lastGroup = "";
  for (const chat of chats) {
    const group = groupLabel(chat.updatedAt);
    if (group !== lastGroup) {
      const heading = document.createElement("div");
      heading.className = "history-group-label";
      heading.textContent = group;
      elements.historyList.append(heading);
      lastGroup = group;
    }
    elements.historyList.append(createHistoryItem(chat));
  }
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function appendInline(parent, text) {
  const tokenPattern =
    /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let cursor = 0;
  let match;

  while ((match = tokenPattern.exec(text))) {
    if (match.index > cursor) {
      parent.append(document.createTextNode(text.slice(cursor, match.index)));
    }

    const token = match[0];
    if (token.startsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = token.slice(2, -2);
      parent.append(strong);
    } else if (token.startsWith("`")) {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      parent.append(code);
    } else if (token.startsWith("*")) {
      const em = document.createElement("em");
      em.textContent = token.slice(1, -1);
      parent.append(em);
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      const href = linkMatch ? safeUrl(linkMatch[2]) : null;
      if (linkMatch && href) {
        const anchor = document.createElement("a");
        anchor.textContent = linkMatch[1];
        anchor.href = href;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        parent.append(anchor);
      } else {
        parent.append(document.createTextNode(token));
      }
    }
    cursor = tokenPattern.lastIndex;
  }

  if (cursor < text.length) {
    parent.append(document.createTextNode(text.slice(cursor)));
  }
}

function createCodeBlock(code, language = "") {
  const wrapper = document.createElement("div");
  wrapper.className = "code-block";
  const head = document.createElement("div");
  head.className = "code-block-head";
  const label = document.createElement("span");
  label.textContent = language || "code";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "code-copy";
  copy.dataset.copyCode = code;
  copy.innerHTML =
    '<svg class="icon" aria-hidden="true"><use href="#icon-copy"></use></svg><span>Copy</span>';
  head.append(label, copy);
  const pre = document.createElement("pre");
  const codeElement = document.createElement("code");
  codeElement.textContent = code;
  pre.append(codeElement);
  wrapper.append(head, pre);
  return wrapper;
}

function createTable(lines) {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const tbody = document.createElement("tbody");
  const parseRow = (line) =>
    line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
  const headerRow = document.createElement("tr");
  parseRow(lines[0]).forEach((cell) => {
    const th = document.createElement("th");
    appendInline(th, cell);
    headerRow.append(th);
  });
  thead.append(headerRow);

  lines.slice(2).forEach((line) => {
    const row = document.createElement("tr");
    parseRow(line).forEach((cell) => {
      const td = document.createElement("td");
      appendInline(td, cell);
      row.append(td);
    });
    tbody.append(row);
  });
  table.append(thead, tbody);
  return table;
}

function renderMarkdown(container, markdown) {
  container.replaceChildren();
  const lines = (markdown || "").replace(/\r/g, "").split("\n");
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (/^```/.test(line)) {
      const language = line.slice(3).trim();
      const code = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      container.append(createCodeBlock(code.join("\n"), language));
      continue;
    }

    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (
      line.includes("|") &&
      index + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s:|-]+\|?\s*$/.test(lines[index + 1])
    ) {
      const tableLines = [line, lines[index + 1]];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        tableLines.push(lines[index]);
        index += 1;
      }
      container.append(createTable(tableLines));
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = Math.min(4, heading[1].length);
      const element = document.createElement(`h${level}`);
      appendInline(element, heading[2]);
      container.append(element);
      index += 1;
      continue;
    }

    if (/^\s*([-*_])\1\1+\s*$/.test(line)) {
      container.append(document.createElement("hr"));
      index += 1;
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const list = document.createElement("ul");
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        const item = document.createElement("li");
        appendInline(item, lines[index].replace(/^\s*[-*+]\s+/, ""));
        list.append(item);
        index += 1;
      }
      container.append(list);
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const list = document.createElement("ol");
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
        const item = document.createElement("li");
        appendInline(item, lines[index].replace(/^\s*\d+\.\s+/, ""));
        list.append(item);
        index += 1;
      }
      container.append(list);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      const quote = document.createElement("blockquote");
      appendInline(quote, quoteLines.join("\n"));
      container.append(quote);
      continue;
    }

    const paragraphLines = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^```/.test(lines[index]) &&
      !/^(#{1,4})\s+/.test(lines[index]) &&
      !/^\s*[-*+]\s+/.test(lines[index]) &&
      !/^\s*\d+\.\s+/.test(lines[index]) &&
      !/^\s*>\s?/.test(lines[index])
    ) {
      paragraphLines.push(lines[index]);
      index += 1;
    }
    const paragraph = document.createElement("p");
    paragraphLines.forEach((paragraphLine, lineIndex) => {
      if (lineIndex) paragraph.append(document.createElement("br"));
      appendInline(paragraph, paragraphLine);
    });
    container.append(paragraph);
  }
}

function createSourcesBlock(sources) {
  const wrapper = document.createElement("div");
  wrapper.className = "sources-block";
  sources.forEach((source, index) => {
    const url = safeUrl(source.url);
    if (!url) return;
    const anchor = document.createElement("a");
    anchor.className = "source-pill";
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    const number = document.createElement("span");
    number.textContent = String(index + 1);
    const title = document.createElement("span");
    title.textContent = truncate(source.title || source.url, 48);
    anchor.append(number, title);
    wrapper.append(anchor);
  });
  return wrapper;
}

function createAssistantMessage(message) {
  const article = document.createElement("article");
  article.className = "message assistant";
  article.dataset.messageId = message.id;

  const meta = document.createElement("div");
  meta.className = "assistant-meta";
  const avatar = document.createElement("span");
  avatar.className = "assistant-avatar";
  const name = document.createElement("span");
  name.className = "assistant-name";
  name.textContent = "GnomeAI";
  const time = document.createElement("span");
  time.textContent = formatRelativeTime(message.createdAt);
  meta.append(avatar, name, time);

  const content = document.createElement("div");
  content.className = "message-content";
  article.append(meta, content);

  const actions = document.createElement("div");
  actions.className = "message-actions";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "message-action";
  copy.dataset.copyMessage = message.id;
  copy.innerHTML =
    '<svg class="icon" aria-hidden="true"><use href="#icon-copy"></use></svg><span>Copy</span>';
  actions.append(copy);
  article.append(actions);

  updateAssistantContent(article, message);
  return article;
}

function updateAssistantContent(article, message) {
  const content = article.querySelector(".message-content");
  if (!content) return;

  if (!message.content && !message.error) {
    content.innerHTML =
      '<span class="typing-indicator" aria-label="GnomeAI scrie"><i></i><i></i><i></i></span>';
    return;
  }

  renderMarkdown(content, message.content);
  if (Array.isArray(message.sources) && message.sources.length) {
    article.querySelector(".sources-block")?.remove();
    article.querySelector(".message-actions")?.before(createSourcesBlock(message.sources));
  }
}

function createUserMessage(message) {
  const row = document.createElement("article");
  row.className = "message user";
  if (message.contextTitle) {
    const context = document.createElement("div");
    context.className = "user-context-pill";
    context.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 18-8-7 18-2.5-7.5L3 11Z"/></svg>';
    const title = document.createElement("span");
    title.textContent = message.contextTitle;
    context.append(title);
    row.append(context);
  }
  const bubble = document.createElement("div");
  bubble.className = "user-bubble";
  bubble.textContent = message.display || message.content;
  row.append(bubble);
  return row;
}

function renderChat() {
  const chat = currentChat();
  const hasMessages = Boolean(chat?.messages.length);
  elements.welcome.hidden = hasMessages;
  elements.thread.hidden = !hasMessages;
  elements.thread.replaceChildren();

  if (!hasMessages) {
    elements.mainScroll.scrollTop = 0;
    return;
  }

  for (const message of chat.messages) {
    elements.thread.append(
      message.role === "user"
        ? createUserMessage(message)
        : createAssistantMessage(message)
    );
  }
  requestAnimationFrame(() => {
    elements.mainScroll.scrollTop = elements.mainScroll.scrollHeight;
  });
}

function scheduleStreamingRender(message) {
  if (state.renderQueued) return;
  state.renderQueued = true;
  requestAnimationFrame(() => {
    state.renderQueued = false;
    const article = elements.thread.querySelector(
      `[data-message-id="${CSS.escape(message.id)}"]`
    );
    if (!article) return;
    const wasNearBottom =
      elements.mainScroll.scrollHeight -
        elements.mainScroll.scrollTop -
        elements.mainScroll.clientHeight <
      120;
    updateAssistantContent(article, message);
    if (wasNearBottom) {
      elements.mainScroll.scrollTop = elements.mainScroll.scrollHeight;
    }
  });
}

function makeTitle(text) {
  let title = (text || "New chat")
    .replace(/^\/\w+\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return truncate(title || "New chat", 48);
}

function setStreaming(active) {
  state.streaming = active;
  updateComposerState();
}

function connectPort() {
  state.port?.disconnect();
  state.port = chrome.runtime.connect({ name: "gnomeai-chat" });
  state.port.onDisconnect.addListener(() => {
    if (state.streaming) {
      finishStreaming({ aborted: true, disconnect: true, immediate: true });
    }
  });
  state.port.onMessage.addListener(handleBackgroundMessage);
  return state.port;
}

function queueStreamText(text) {
  if (!text) return;
  state.streamQueue += text;
  startStreamPump();
}

function startStreamPump() {
  if (state.streamTimer) return;
  const pump = () => {
    state.streamTimer = null;
    const chat = currentChat();
    const message = chat?.messages.find(
      (item) => item.id === state.streamMessageId
    );
    if (!message) return;

    if (state.streamQueue) {
      const match = state.streamQueue.match(/^\s*\S+\s*/);
      const unit = match
        ? match[0]
        : state.streamQueue.slice(0, Math.min(8, state.streamQueue.length));
      state.streamQueue = state.streamQueue.slice(unit.length);
      message.content += unit;
      scheduleStreamingRender(message);
      const delay =
        state.streamQueue.length > 800
          ? 8
          : state.streamQueue.length > 400
            ? 14
            : state.streamQueue.length > 180
              ? 24
              : 42;
      state.streamTimer = setTimeout(pump, delay);
      return;
    }

    if (state.streamDonePending) {
      finalizeStreaming(state.streamFinishOptions || {});
    }
  };
  pump();
}

function finishStreaming(options = {}) {
  state.streamDonePending = true;
  state.streamFinishOptions = options;
  if (options.immediate) {
    state.streamQueue = "";
    finalizeStreaming(options);
    return;
  }
  startStreamPump();
}

function finalizeStreaming({ aborted = false, disconnect = false } = {}) {
  if (state.streamTimer) clearTimeout(state.streamTimer);
  state.streamTimer = null;
  state.streamQueue = "";
  state.streamDonePending = false;
  state.streamFinishOptions = null;
  const chat = currentChat();
  const message = chat?.messages.find((item) => item.id === state.streamMessageId);
  if (message) {
    if (!message.content) {
      message.content = aborted
        ? "Response stopped."
        : disconnect
          ? "The extension background connection closed."
          : "No response was received.";
    }
  }
  if (chat) {
    chat.updatedAt = Date.now();
    saveChats();
  }
  setStreaming(false);
  state.streamMessageId = null;
  state.streamRawContent = "";
  updateConnectionLabels();
  renderChat();
  renderHistory();
}

function handleBackgroundMessage(message) {
  const chat = currentChat();
  const assistant = chat?.messages.find((item) => item.id === state.streamMessageId);

  if (message.type === "STATUS") {
    elements.statusText.textContent = message.message;
    return;
  }
  if (message.type === "NOTICE") {
    showNotice(message.message, message.tone || "warning");
    return;
  }
  if (message.type === "PAGE_CONTEXT") {
    elements.activePageTitle.textContent = message.title || state.page.title;
    elements.tabPickerTitle.textContent = message.title || state.page.title;
    return;
  }
  if (message.type === "SOURCES" && assistant) {
    assistant.sources = message.sources;
    return;
  }
  if (message.type === "START") {
    elements.statusText.textContent = "Preparing response...";
    state.streamQueue = "";
    state.streamRawContent = "";
    state.streamDonePending = false;
    state.streamFinishOptions = null;
    return;
  }
  if (message.type === "CHUNK" && assistant) {
    const chunk = message.content || "";
    assistant.rawContent = (assistant.rawContent || "") + chunk;
    state.streamRawContent = assistant.rawContent;
    queueStreamText(chunk);
    return;
  }
  if (message.type === "DONE") {
    if (assistant) {
      const fullText = message.text || assistant.rawContent || assistant.content;
      const displayed = assistant.content || "";
      assistant.rawContent = fullText;
      if (message.aborted) {
        state.streamQueue = "";
      } else if (fullText.startsWith(displayed)) {
        state.streamQueue = fullText.slice(displayed.length);
      } else {
        assistant.content = "";
        state.streamQueue = fullText;
      }
    }
    finishStreaming({ aborted: message.aborted });
    return;
  }
  if (message.type === "ERROR") {
    showNotice(message.message, "error", 0);
    if (assistant) {
      assistant.error = true;
      assistant.content =
        assistant.content ||
        `${message.message}${message.details ? `\n\n\`${message.details}\`` : ""}`;
    }
    finishStreaming({ immediate: true });
  }
}

async function sendMessage(textOverride) {
  if (state.streaming) return;
  const typed = (textOverride ?? elements.prompt.value).trim();
  if (!typed && !state.pendingFile) return;

  const chat = ensureChat();
  const file = state.pendingFile;
  const content = [
    typed,
    file ? `\n\n--- FILE: ${file.name} ---\n${file.content}` : ""
  ].join("").trim();
  const display = [typed, file ? `📎 ${file.name}` : ""].join("\n").trim();

  const userMessage = {
    id: uid("msg"),
    role: "user",
    content,
    display,
    contextTitle: state.includePage ? state.page.title : "",
    contextUrl: state.includePage ? state.page.url : "",
    createdAt: Date.now()
  };
  const assistantMessage = {
    id: uid("msg"),
    role: "assistant",
    content: "",
    sources: [],
    createdAt: Date.now()
  };

  chat.messages.push(userMessage, assistantMessage);
  if (!chat.messages.some((message) => message.role === "user" && message.id !== userMessage.id)) {
    chat.title = makeTitle(typed || file?.name || "Attached file");
  }
  chat.updatedAt = Date.now();
  saveChats();

  elements.prompt.value = "";
  elements.fileInput.value = "";
  state.pendingFile = null;
  elements.attachmentChip.hidden = true;
  autosizeInput();
  showNotice("");
  state.streamMessageId = assistantMessage.id;
  state.streamQueue = "";
  state.streamRawContent = "";
  state.streamDonePending = false;
  state.streamFinishOptions = null;
  setStreaming(true);
  renderChat();
  renderHistory();

  const history = chat.messages
    .filter((message) => message.id !== assistantMessage.id)
    .map((message) => ({ role: message.role, content: message.content }));

  try {
    const port = connectPort();
    port.postMessage({
      type: "CHAT",
      messages: history,
      includePage: state.includePage,
      webSearch: state.webSearch,
      tabId: state.page.id,
      settings: {
        provider_type: state.settings.provider_type,
        model: state.settings.model,
        provider_url: state.settings.provider_url
      }
    });
  } catch (error) {
    showNotice(`Could not start the conversation: ${error.message}`, "error", 0);
    finishStreaming({ disconnect: true, immediate: true });
  }
}

function stopStreaming() {
  state.streamQueue = "";
  state.port?.postMessage({ type: "STOP" });
  elements.statusText.textContent = "Stopping response...";
}

function newChat() {
  if (state.streaming) state.port?.postMessage({ type: "STOP" });
  state.activeChatId = null;
  state.streaming = false;
  state.streamMessageId = null;
  elements.prompt.value = "";
  state.pendingFile = null;
  elements.attachmentChip.hidden = true;
  saveChats();
  renderChat();
  renderHistory();
  closeHistory();
  updateComposerState();
  requestAnimationFrame(() => elements.prompt.focus());
}

function switchChat(id) {
  if (!state.chats[id] || id === state.activeChatId) {
    closeHistory();
    return;
  }
  if (state.streaming) state.port?.postMessage({ type: "STOP" });
  state.activeChatId = id;
  state.streaming = false;
  state.streamMessageId = null;
  saveChats();
  renderChat();
  renderHistory();
  closeHistory();
  updateComposerState();
}

function deleteChat(id) {
  const chat = state.chats[id];
  if (!chat) return;
  if (id === state.activeChatId && state.streaming) state.port?.postMessage({ type: "STOP" });
  delete state.chats[id];
  if (state.activeChatId === id) {
    state.activeChatId = null;
    state.streaming = false;
    state.streamMessageId = null;
  }
  saveChats();
  renderChat();
  renderHistory();
  updateComposerState();
  showToast("Conversation deleted.", "Undo", () => {
    state.chats[id] = chat;
    state.activeChatId = id;
    saveChats();
    renderChat();
    renderHistory();
  });
}

function openHistory() {
  elements.historyScrim.hidden = false;
  elements.historyDrawer.classList.add("is-open");
  elements.historyDrawer.setAttribute("aria-hidden", "false");
  renderHistory();
  requestAnimationFrame(() => elements.historySearch.focus());
}

function closeHistory() {
  elements.historyScrim.hidden = true;
  elements.historyDrawer.classList.remove("is-open");
  elements.historyDrawer.setAttribute("aria-hidden", "true");
}

function populateProviderSelect() {
  if (elements.providerSelect.options.length) return;
  for (const provider of providerOptions()) {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.label;
    elements.providerSelect.append(option);
  }
}

async function ensureProviderPermission(providerUrl) {
  const url = new URL(providerUrl);
  const pattern = `${url.protocol}//${url.host}/*`;
  return chrome.permissions.request({ origins: [pattern] });
}

function rememberProviderForm() {
  const providerId = state.formProviderId;
  if (!providerId) return;
  state.settings.provider_configs = {
    ...(state.settings.provider_configs || {}),
    [providerId]: {
      provider_url: elements.providerUrl.value.trim(),
      model: elements.modelInput.value.trim()
    }
  };
  state.settings.provider_api_keys = {
    ...(state.settings.provider_api_keys || {}),
    [providerId]: elements.providerApiKey.value.trim()
  };
}

function loadProviderForm(providerId) {
  const provider = getProvider(providerId);
  const config = state.settings.provider_configs?.[providerId] || {};
  elements.providerSelect.value = providerId;
  elements.providerUrl.value = config.provider_url || provider.baseUrl;
  elements.modelInput.value = config.model || provider.model || "";
  elements.providerApiKey.value =
    state.settings.provider_api_keys?.[providerId] || "";
  elements.providerApiKey.placeholder = provider.requiresKey
    ? `${provider.shortLabel} API key`
    : provider.keyOptional
      ? `${provider.shortLabel} API key (optional)`
      : "Not required for this provider";
  elements.providerApiKey.disabled =
    !provider.requiresKey && !provider.keyOptional;
  state.formProviderId = providerId;
}

function populateSettingsForm() {
  populateProviderSelect();
  loadProviderForm(state.settings.provider_type || DEFAULT_PROVIDER);
  elements.braveKey.value = state.settings.brave_api_key || "";
  state.dialogTheme = state.settings.theme;
  updateThemeButtons();
}

async function openSettings() {
  populateSettingsForm();
  elements.settingsDialog.showModal();
  await refreshModels(false);
}

function closeSettings() {
  applyTheme(state.settings.theme);
  elements.settingsDialog.close();
}

async function refreshModels(showResult = true) {
  const button = $("refreshModelsButton");
  const previousLabel = button.innerHTML;
  button.disabled = true;
  button.textContent = "Loading...";

  try {
    if (!(await ensureProviderPermission(elements.providerUrl.value))) {
      throw new Error("Site permission is required to contact this provider.");
    }
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_LIST_MODELS",
      providerId: state.formProviderId,
      providerUrl: elements.providerUrl.value,
      apiKey: elements.providerApiKey.value.trim()
    });
    if (!response?.ok) {
      throw new Error(response?.error || "The provider did not respond.");
    }

    elements.modelSelect.replaceChildren();
    if (!response.models.length) {
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "No models returned";
      elements.modelSelect.append(option);
    } else {
      for (const model of response.models) {
        const option = document.createElement("option");
        option.value = model;
        option.textContent = model;
        elements.modelSelect.append(option);
      }
      elements.modelSelect.value = response.models.includes(elements.modelInput.value)
        ? elements.modelInput.value
        : response.models[0];
    }
    if (showResult) showToast(`${response.models.length} models available.`);
  } catch (error) {
    elements.modelSelect.replaceChildren();
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Connection unavailable";
    elements.modelSelect.append(option);
    if (showResult) showToast(error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = previousLabel;
  }
}

async function testProvider() {
  const button = $("testProviderButton");
  button.disabled = true;
  button.textContent = "Testing...";
  try {
    if (!(await ensureProviderPermission(elements.providerUrl.value))) {
      throw new Error("Site permission is required to contact this provider.");
    }
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_TEST_PROVIDER",
      providerId: state.formProviderId,
      providerUrl: elements.providerUrl.value,
      apiKey: elements.providerApiKey.value.trim()
    });
    if (!response?.ok) throw new Error(response?.error || "Connection failed.");
    showToast(`${getProvider(state.formProviderId).shortLabel} connected. ${response.models.length} models found.`);
  } catch (error) {
    showToast(`Connection failed: ${error.message}`, "", null, 7000);
  } finally {
    button.disabled = false;
    button.textContent = "Test connection";
  }
}

async function testBrave() {
  const button = $("testBraveButton");
  const apiKey = elements.braveKey.value.trim();
  if (!apiKey) {
    showToast("Enter the Brave Search API key first.");
    elements.braveKey.focus();
    return;
  }

  button.disabled = true;
  const previous = button.textContent;
  button.textContent = "Testing...";
  try {
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_TEST_BRAVE",
      apiKey
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Brave rejected the API key.");
    }
    showToast(`Brave Search works. ${response.count} test results.`);
  } catch (error) {
    showToast(`Brave Search: ${error.message}`, "", null, 7000);
  } finally {
    button.disabled = false;
    button.textContent = previous;
  }
}

async function saveSettings(event) {
  event.preventDefault();
  rememberProviderForm();
  const providerId = state.formProviderId;
  const provider = getProvider(providerId);
  const providerUrl = elements.providerUrl.value.trim();
  const model = elements.modelInput.value.trim() || elements.modelSelect.value.trim();
  if (!model) {
    showToast("Choose a model or enter a model ID.");
    return;
  }

  try {
    const parsed = new URL(providerUrl || DEFAULT_SETTINGS.provider_url);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
  } catch {
    showToast("The provider URL must be a valid http or https URL.");
    return;
  }
  if (!(await ensureProviderPermission(providerUrl))) {
    showToast("Site permission is required to contact this provider.");
    return;
  }

  state.settings = {
    ...state.settings,
    provider_type: providerId,
    model,
    provider_url: providerUrl.replace(/\/+$/, ""),
    brave_api_key: elements.braveKey.value.trim(),
    theme: state.dialogTheme,
    page_context: state.includePage,
    web_search: state.webSearch
  };
  await storageSet({
    provider_type: state.settings.provider_type,
    model: state.settings.model,
    provider_url: state.settings.provider_url,
    provider_configs: state.settings.provider_configs,
    provider_api_keys: state.settings.provider_api_keys,
    brave_api_key: state.settings.brave_api_key,
    theme: state.settings.theme,
    page_context: state.settings.page_context,
    web_search: state.settings.web_search
  });
  await syncStorageSet({
    brave_api_key: state.settings.brave_api_key,
    provider_api_keys: state.settings.provider_api_keys,
    provider_configs: state.settings.provider_configs,
    provider_type: state.settings.provider_type,
    provider_url: state.settings.provider_url,
    model: state.settings.model,
    theme: state.settings.theme
  });
  applyTheme(state.settings.theme);
  updateConnectionLabels();
  closeSettings();
  showToast(`${provider.shortLabel} settings saved.`);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied to clipboard.", "", null, 2200);
  } catch {
    showToast("Copy failed.");
  }
}

async function handleFile(file) {
  if (!file) return;
  if (file.size > 750_000) {
    showNotice("The file is too large. The limit is 750 KB.", "error");
    return;
  }
  if (!/^(text\/|application\/(json|xml|javascript|x-yaml))/.test(file.type) && !/\.(txt|md|csv|json|html|css|js|ts|xml|ya?ml)$/i.test(file.name)) {
    showNotice("Only text files can be attached.", "error");
    return;
  }
  try {
    state.pendingFile = { name: file.name, content: await file.text() };
    elements.attachmentName.textContent = file.name;
    elements.attachmentChip.hidden = false;
    showNotice("");
  } catch {
    showNotice("The file could not be read.", "error");
  }
}

function bindEvents() {
  if (isOverlay || isWindowMode) {
    const closeButton = $("overlayCloseButton");
    closeButton.hidden = false;
    closeButton.addEventListener("click", () => {
      if (isOverlay) {
        window.parent.postMessage({ type: "GNOMEAI_CLOSE_OVERLAY" }, "*");
      } else {
        window.close();
      }
    });
  }
  $("historyButton").addEventListener("click", openHistory);
  $("closeHistoryButton").addEventListener("click", closeHistory);
  elements.historyScrim.addEventListener("click", closeHistory);
  elements.tabPickerButton.addEventListener("click", async (event) => {
    event.stopPropagation();
    const willOpen = elements.tabPickerPopover.hidden;
    setTabPickerOpen(willOpen, willOpen);
    if (willOpen) await refreshTabPicker();
  });
  elements.refreshTabsButton.addEventListener("click", (event) => {
    event.stopPropagation();
    refreshTabPicker();
  });
  elements.tabPickerList.addEventListener("click", (event) => {
    const item = event.target.closest("[data-working-tab-id]");
    if (item) selectWorkingTab(Number(item.dataset.workingTabId));
  });
  document.addEventListener("click", (event) => {
    if (!elements.tabPickerWrap.contains(event.target)) closeTabPicker();
  });
  $("newChatButton").addEventListener("click", newChat);
  $("drawerNewChat").addEventListener("click", newChat);
  $("settingsButton").addEventListener("click", openSettings);
  $("closeSettingsButton").addEventListener("click", closeSettings);
  $("openOptionsButton").addEventListener("click", () =>
    chrome.runtime.sendMessage({ type: "GNOMEAI_OPEN_OPTIONS" })
  );
  elements.historySearch.addEventListener("input", () => {
    state.historyQuery = elements.historySearch.value;
    renderHistory();
  });
  elements.historyList.addEventListener("click", (event) => {
    const deleteButton = event.target.closest("[data-delete-chat]");
    if (deleteButton) {
      event.stopPropagation();
      deleteChat(deleteButton.dataset.deleteChat);
      return;
    }
    const item = event.target.closest("[data-chat-id]");
    if (item) switchChat(item.dataset.chatId);
  });
  elements.historyList.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target.closest(".history-delete")) return;
    const item = event.target.closest("[data-chat-id]");
    if (item) {
      event.preventDefault();
      switchChat(item.dataset.chatId);
    }
  });

  elements.send.addEventListener("click", () => sendMessage());
  elements.stop.addEventListener("click", stopStreaming);
  elements.prompt.addEventListener("input", autosizeInput);
  elements.prompt.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault();
      sendMessage();
    }
  });
  elements.webToggle.addEventListener("click", () => {
    state.webSearch = !state.webSearch;
    state.settings.web_search = state.webSearch;
    storageSet({ web_search: state.webSearch });
    updateComposerState();
  });
  elements.contextToggle.addEventListener("click", () => {
    if (!state.page.readable) return;
    state.includePage = !state.includePage;
    state.settings.page_context = state.includePage;
    storageSet({ page_context: state.includePage });
    updateComposerState();
  });
  elements.composerContextButton.addEventListener("click", () => {
    if (!state.page.readable) return;
    elements.contextToggle.click();
  });

  $("attachButton").addEventListener("click", () => elements.fileInput.click());
  elements.fileInput.addEventListener("change", () =>
    handleFile(elements.fileInput.files?.[0])
  );
  $("removeAttachment").addEventListener("click", () => {
    state.pendingFile = null;
    elements.fileInput.value = "";
    elements.attachmentChip.hidden = true;
  });

  document.querySelectorAll("[data-suggestion]").forEach((button) => {
    button.addEventListener("click", () => {
      state.includePage = state.page.readable;
      updateComposerState();
      elements.prompt.value = button.dataset.suggestion;
      autosizeInput();
      sendMessage();
    });
  });

  elements.thread.addEventListener("click", (event) => {
    const codeButton = event.target.closest("[data-copy-code]");
    if (codeButton) {
      copyText(codeButton.dataset.copyCode || "");
      return;
    }
    const messageButton = event.target.closest("[data-copy-message]");
    if (messageButton) {
      const chat = currentChat();
      const message = chat?.messages.find(
        (item) => item.id === messageButton.dataset.copyMessage
      );
      if (message?.content) copyText(message.content);
    }
  });

  elements.settingsForm.addEventListener("submit", saveSettings);
  elements.providerSelect.addEventListener("change", () => {
    rememberProviderForm();
    loadProviderForm(elements.providerSelect.value);
    elements.modelSelect.replaceChildren();
  });
  $("refreshModelsButton").addEventListener("click", () => refreshModels(true));
  $("testProviderButton").addEventListener("click", testProvider);
  $("testBraveButton").addEventListener("click", testBrave);
  elements.modelSelect.addEventListener("change", () => {
    if (elements.modelSelect.value) elements.modelInput.value = elements.modelSelect.value;
  });
  $("toggleKeyButton").addEventListener("click", () => {
    const show = elements.braveKey.type === "password";
    elements.braveKey.type = show ? "text" : "password";
    $("toggleKeyButton").textContent = show ? "Hide" : "Show";
  });
  $("toggleProviderKeyButton").addEventListener("click", () => {
    const show = elements.providerApiKey.type === "password";
    elements.providerApiKey.type = show ? "text" : "password";
    $("toggleProviderKeyButton").textContent = show ? "Hide" : "Show";
  });
  document.querySelectorAll("[data-theme-value]").forEach((button) => {
    button.addEventListener("click", () => {
      state.dialogTheme = button.dataset.themeValue;
      applyTheme(state.dialogTheme);
    });
  });

  elements.settingsDialog.addEventListener("click", (event) => {
    if (event.target === elements.settingsDialog) closeSettings();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!elements.tabPickerPopover.hidden) closeTabPicker(true);
      else if (elements.settingsDialog.open) closeSettings();
      else if (elements.historyDrawer.classList.contains("is-open")) closeHistory();
    }
  });

  chrome.tabs.onActivated.addListener(() => {
    closeTabPicker();
    refreshPageInfo();
    if (!elements.tabPickerPopover.hidden) refreshTabPicker();
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (
      tabId === state.page.id &&
      (changeInfo.status === "complete" ||
        changeInfo.title ||
        changeInfo.url)
    ) {
      refreshPageInfo();
    }
    if (!elements.tabPickerPopover.hidden) refreshTabPicker();
  });
  chrome.tabs.onCreated.addListener(() => {
    if (!elements.tabPickerPopover.hidden) refreshTabPicker();
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    if (tabId === state.page.id) refreshPageInfo();
    if (!elements.tabPickerPopover.hidden) refreshTabPicker();
  });
  chrome.tabs.onMoved.addListener(() => {
    if (!elements.tabPickerPopover.hidden) refreshTabPicker();
  });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (!["local", "sync"].includes(areaName)) return;
    if (changes.brave_api_key) {
      state.settings.brave_api_key =
        changes.brave_api_key.newValue || "";
    }
    if (changes.web_search) {
      state.webSearch = Boolean(changes.web_search.newValue);
      updateComposerState();
    }
  });
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => {
      if (state.settings.theme === "system") applyTheme("system");
    });
}

async function init() {
  await loadState();
  applyTheme(state.settings.theme);
  updateConnectionLabels();
  updateComposerState();
  bindEvents();
  renderChat();
  renderHistory();
  await refreshPageInfo();
  autosizeInput();
  requestAnimationFrame(() => elements.prompt.focus());
}

init().catch((error) => {
  showNotice(`Extensia nu a pornit corect: ${error.message}`, "error", 0);
});
