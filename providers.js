export const PROVIDERS = {
  "qwen-code": {
    label: "Qwen Code Subscription",
    shortLabel: "Qwen Code",
    api: "qwen",
    baseUrl: "http://127.0.0.1:4175",
    model: "qwen-subscription/qwen4-max",
    requiresKey: false,
    hint: "Uses the authenticated local Qwen Code bridge."
  },
  openai: {
    label: "OpenAI",
    shortLabel: "OpenAI",
    api: "openai",
    baseUrl: "https://api.openai.com/v1",
    model: "",
    requiresKey: true,
    hint: "Uses the OpenAI Chat Completions API."
  },
  "openai-subscription": {
    label: "OpenAI / ChatGPT Subscription",
    shortLabel: "ChatGPT",
    api: "codex-subscription",
    baseUrl: "http://127.0.0.1:4175/local/codex",
    model: "gpt-6.2-astra",
    requiresKey: false,
    staticModels: [
      "gpt-6.2-astra",
      "gpt-6.2-sol",
      "gpt-5.2-codex",
      "gpt-5.1-codex-max"
    ],
    hint: "Uses the local Codex subscription login. Run `codex login` if needed."
  },
  anthropic: {
    label: "Anthropic Claude",
    shortLabel: "Claude",
    api: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    model: "",
    requiresKey: true,
    hint: "Uses the Anthropic Messages API."
  },
  "claude-code": {
    label: "Anthropic / Claude Subscription",
    shortLabel: "Claude Code",
    api: "claude-code",
    baseUrl: "http://127.0.0.1:4175/local/claude",
    model: "sonnet",
    requiresKey: false,
    staticModels: ["sonnet", "opus", "haiku"],
    hint: "Uses the locally installed Claude Code login. Run `claude` if needed."
  },
  gemini: {
    label: "Google Gemini",
    shortLabel: "Gemini",
    api: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "",
    requiresKey: true,
    hint: "Uses Gemini's OpenAI-compatible endpoint."
  },
  openrouter: {
    label: "OpenRouter",
    shortLabel: "OpenRouter",
    api: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "",
    requiresKey: true,
    hint: "OpenAI-compatible access to many hosted models."
  },
  deepseek: {
    label: "DeepSeek",
    shortLabel: "DeepSeek",
    api: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    model: "",
    requiresKey: true,
    hint: "Uses DeepSeek's OpenAI-compatible API."
  },
  groq: {
    label: "Groq",
    shortLabel: "Groq",
    api: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "",
    requiresKey: true,
    hint: "Low-latency OpenAI-compatible inference."
  },
  mistral: {
    label: "Mistral AI",
    shortLabel: "Mistral",
    api: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    model: "",
    requiresKey: true,
    hint: "Uses the Mistral OpenAI-compatible API."
  },
  xai: {
    label: "xAI Grok",
    shortLabel: "xAI",
    api: "openai",
    baseUrl: "https://api.x.ai/v1",
    model: "",
    requiresKey: true,
    hint: "Uses the xAI OpenAI-compatible API."
  },
  together: {
    label: "Together AI",
    shortLabel: "Together",
    api: "openai",
    baseUrl: "https://api.together.xyz/v1",
    model: "",
    requiresKey: true,
    hint: "OpenAI-compatible open-model hosting."
  },
  fireworks: {
    label: "Fireworks AI",
    shortLabel: "Fireworks",
    api: "openai",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    model: "",
    requiresKey: true,
    hint: "OpenAI-compatible model inference."
  },
  perplexity: {
    label: "Perplexity",
    shortLabel: "Perplexity",
    api: "openai",
    baseUrl: "https://api.perplexity.ai",
    model: "",
    requiresKey: true,
    hint: "OpenAI-compatible chat with web-grounded models."
  },
  cohere: {
    label: "Cohere",
    shortLabel: "Cohere",
    api: "openai",
    baseUrl: "https://api.cohere.ai/compatibility/v1",
    model: "",
    requiresKey: true,
    hint: "Uses Cohere's OpenAI-compatibility endpoint."
  },
  ollama: {
    label: "Ollama",
    shortLabel: "Ollama",
    api: "openai",
    baseUrl: "http://localhost:11434/v1",
    model: "",
    requiresKey: false,
    keyOptional: true,
    hint: "Local OpenAI-compatible Ollama endpoint."
  },
  lmstudio: {
    label: "LM Studio",
    shortLabel: "LM Studio",
    api: "openai",
    baseUrl: "http://127.0.0.1:1234/v1",
    model: "",
    requiresKey: false,
    keyOptional: true,
    hint: "Local OpenAI-compatible LM Studio server."
  },
  custom: {
    label: "Custom OpenAI-compatible",
    shortLabel: "Custom",
    api: "openai",
    baseUrl: "",
    model: "",
    requiresKey: false,
    keyOptional: true,
    hint: "Any endpoint that implements /chat/completions and /models."
  }
};

export const DEFAULT_PROVIDER = "qwen-code";

export function getProvider(id) {
  return PROVIDERS[id] || PROVIDERS[DEFAULT_PROVIDER];
}

export function providerOptions() {
  return Object.entries(PROVIDERS).map(([id, value]) => ({
    id,
    ...value
  }));
}
