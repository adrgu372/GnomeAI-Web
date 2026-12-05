import {
  DEFAULT_PROVIDER,
  getProvider,
  providerOptions
} from "./providers.js";

const DEFAULTS = {
  provider_type: DEFAULT_PROVIDER,
  provider_url: getProvider(DEFAULT_PROVIDER).baseUrl,
  model: getProvider(DEFAULT_PROVIDER).model,
  provider_configs: {},
  provider_api_keys: {},
  brave_api_key: "",
  theme: "system",
  web_search: false,
  page_context: true
};

const $ = (id) => document.getElementById(id);
let statusTimer = null;
let settings = { ...DEFAULTS };
let formProviderId = DEFAULT_PROVIDER;

function storageGet(defaults) {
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

function showStatus(message, isError = false, timeout = 4200) {
  clearTimeout(statusTimer);
  const toast = $("status");
  toast.textContent = message;
  toast.style.background = isError ? "#9f3045" : "#202330";
  toast.hidden = false;
  statusTimer = setTimeout(() => {
    toast.hidden = true;
  }, timeout);
}

function normalizeUrl(value, providerId) {
  try {
    const fallback = getProvider(providerId).baseUrl;
    const url = new URL(value.trim() || fallback);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function populateProviderSelect() {
  const select = $("providerSelect");
  if (select.options.length) return;
  for (const provider of providerOptions()) {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.label;
    select.append(option);
  }
}

async function ensureProviderPermission(providerUrl) {
  const url = new URL(providerUrl);
  const pattern = `${url.protocol}//${url.host}/*`;
  return chrome.permissions.request({ origins: [pattern] });
}

function rememberProviderForm() {
  if (!formProviderId) return;
  settings.provider_configs = {
    ...(settings.provider_configs || {}),
    [formProviderId]: {
      provider_url: $("providerUrl").value.trim(),
      model: $("model").value.trim()
    }
  };
  settings.provider_api_keys = {
    ...(settings.provider_api_keys || {}),
    [formProviderId]: $("providerApiKey").value.trim()
  };
}

function loadProviderForm(providerId) {
  const provider = getProvider(providerId);
  const config = settings.provider_configs?.[providerId] || {};
  formProviderId = providerId;
  $("providerSelect").value = providerId;
  $("providerUrl").value = config.provider_url || provider.baseUrl;
  $("model").value = config.model || provider.model || "";
  $("providerApiKey").value =
    settings.provider_api_keys?.[providerId] || "";
  $("providerApiKey").disabled = !provider.requiresKey;
  $("providerApiKey").placeholder = provider.requiresKey
    ? `${provider.shortLabel} API key`
    : provider.keyOptional
      ? `${provider.shortLabel} API key (optional)`
      : "Not required for this provider";
  $("providerApiKey").disabled =
    !provider.requiresKey && !provider.keyOptional;
  $("providerHint").textContent = provider.hint;
  $("modelSelect").replaceChildren();
}

async function loadSettings() {
  const [stored, synced] = await Promise.all([
    storageGet(DEFAULTS),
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
  settings = {
    ...DEFAULTS,
    ...stored,
    provider_api_keys: {
      ...(stored.provider_api_keys || {}),
      ...(synced.provider_api_keys || {})
    },
    provider_type: synced.provider_type || stored.provider_type,
    provider_url: synced.provider_url || stored.provider_url,
    model: synced.model || stored.model,
    theme: synced.theme || stored.theme,
    provider_configs: {
      ...(stored.provider_configs || {}),
      ...(synced.provider_configs || {})
    },
    brave_api_key: synced.brave_api_key || stored.brave_api_key || ""
  };
  populateProviderSelect();
  loadProviderForm(settings.provider_type || DEFAULT_PROVIDER);
  $("braveKey").value = settings.brave_api_key;
  $("theme").value = settings.theme;
}

function fillModelSelect(models, selectedModel) {
  const select = $("modelSelect");
  select.replaceChildren();

  if (!models.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No models returned";
    select.append(option);
    return;
  }

  for (const model of models) {
    const option = document.createElement("option");
    option.value = model;
    option.textContent = model;
    select.append(option);
  }
  select.value = models.includes(selectedModel) ? selectedModel : models[0];
}

async function refreshModels(notify = true) {
  const button = $("refreshModels");
  const providerUrl = normalizeUrl($("providerUrl").value, formProviderId);
  if (!providerUrl) {
    showStatus("Enter a valid provider URL.", true);
    return;
  }

  button.disabled = true;
  button.textContent = "Loading...";
  try {
    if (!(await ensureProviderPermission(providerUrl))) {
      throw new Error("Site permission is required to contact this provider.");
    }
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_LIST_MODELS",
      providerId: formProviderId,
      providerUrl,
      apiKey: $("providerApiKey").value.trim()
    });
    if (!response?.ok) {
      throw new Error(response?.error || "The provider did not respond.");
    }
    fillModelSelect(response.models, $("model").value);
    if (notify) showStatus(`${response.models.length} models available.`);
  } catch (error) {
    fillModelSelect([], "");
    showStatus(`Could not load models: ${error.message}`, true, 6500);
  } finally {
    button.disabled = false;
    button.textContent = "Load models";
  }
}

async function testConnection() {
  const button = $("testConnection");
  const providerUrl = normalizeUrl($("providerUrl").value, formProviderId);
  if (!providerUrl) {
    showStatus("Enter a valid provider URL.", true);
    return;
  }

  button.disabled = true;
  button.textContent = "Testing...";
  try {
    if (!(await ensureProviderPermission(providerUrl))) {
      throw new Error("Site permission is required to contact this provider.");
    }
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_TEST_PROVIDER",
      providerId: formProviderId,
      providerUrl,
      apiKey: $("providerApiKey").value.trim()
    });
    if (!response?.ok) throw new Error(response?.error || "Connection failed.");
    showStatus(
      `${getProvider(formProviderId).shortLabel} connected. ${response.models.length} models found.`
    );
  } catch (error) {
    showStatus(`Connection failed: ${error.message}`, true, 7000);
  } finally {
    button.disabled = false;
    button.textContent = "Test connection";
  }
}

async function testBrave() {
  const button = $("testBrave");
  const apiKey = $("braveKey").value.trim();
  if (!apiKey) {
    showStatus("Enter the Brave Search API key first.", true);
    $("braveKey").focus();
    return;
  }

  button.disabled = true;
  button.textContent = "Testing...";
  try {
    const response = await chrome.runtime.sendMessage({
      type: "GNOMEAI_TEST_BRAVE",
      apiKey
    });
    if (!response?.ok) {
      throw new Error(response?.error || "Brave rejected the API key.");
    }
    showStatus(`Brave Search works. ${response.count} test results.`);
  } catch (error) {
    showStatus(`Brave Search: ${error.message}`, true, 7000);
  } finally {
    button.disabled = false;
    button.textContent = "Test key";
  }
}

async function saveSettings(event) {
  event.preventDefault();
  rememberProviderForm();
  const providerUrl = normalizeUrl($("providerUrl").value, formProviderId);
  const model = $("model").value.trim() || $("modelSelect").value.trim();
  if (!providerUrl) {
    showStatus("The provider URL must be a valid http or https URL.", true);
    return;
  }
  if (!model) {
    showStatus("Choose a model or enter a model ID.", true);
    return;
  }
  if (!(await ensureProviderPermission(providerUrl))) {
    showStatus("Site permission is required to contact this provider.", true);
    return;
  }

  settings.provider_configs[formProviderId] = {
    provider_url: providerUrl,
    model
  };
  settings = {
    ...settings,
    provider_type: formProviderId,
    provider_url: providerUrl,
    model,
    brave_api_key: $("braveKey").value.trim(),
    theme: $("theme").value
  };
  await storageSet({
    provider_type: settings.provider_type,
    provider_url: settings.provider_url,
    model: settings.model,
    provider_configs: settings.provider_configs,
    provider_api_keys: settings.provider_api_keys,
    brave_api_key: settings.brave_api_key,
    theme: settings.theme
  });
  await syncStorageSet({
    brave_api_key: settings.brave_api_key,
    provider_api_keys: settings.provider_api_keys,
    provider_configs: settings.provider_configs,
    provider_type: settings.provider_type,
    provider_url: settings.provider_url,
    model: settings.model,
    theme: settings.theme
  });
  showStatus(`${getProvider(formProviderId).shortLabel} settings saved.`);
}

function bindEvents() {
  $("settingsForm").addEventListener("submit", saveSettings);
  $("providerSelect").addEventListener("change", () => {
    rememberProviderForm();
    loadProviderForm($("providerSelect").value);
  });
  $("refreshModels").addEventListener("click", () => refreshModels(true));
  $("testConnection").addEventListener("click", testConnection);
  $("testBrave").addEventListener("click", testBrave);
  $("modelSelect").addEventListener("change", () => {
    if ($("modelSelect").value) $("model").value = $("modelSelect").value;
  });
  $("toggleProviderKey").addEventListener("click", () => {
    const visible = $("providerApiKey").type === "text";
    $("providerApiKey").type = visible ? "password" : "text";
    $("toggleProviderKey").textContent = visible ? "Show" : "Hide";
  });
  $("toggleKey").addEventListener("click", () => {
    const visible = $("braveKey").type === "text";
    $("braveKey").type = visible ? "password" : "text";
    $("toggleKey").textContent = visible ? "Show" : "Hide";
  });
}

async function init() {
  bindEvents();
  try {
    await loadSettings();
  } catch (error) {
    showStatus(`Could not load settings: ${error.message}`, true, 0);
  }
}

init();
