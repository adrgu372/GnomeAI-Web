# GnomeAI

GnomeAI is a persistent AI sidebar that stays docked to the right side of the
browser. It supports page context, conversation history, optional Brave Search,
and a broad selection of hosted, subscription, and local model providers.

## Features

- Open the native browser side panel with `Ctrl+Shift+Y` (or `Ctrl+Shift+G`) or the toolbar button.
- Let the browser reserve a separate page viewport so the sidebar never covers content.
- Choose any readable open tab as the side panel's working page.
- Keep one conversation history across tab changes and navigation.
- Add page text or selected text as model context.
- Attach small text files.
- Render Markdown and code blocks with copy actions.
- Use BrowserOS neo MCP browser tools when running through Qwen Code.
- Switch providers without losing provider-specific URLs, models, or API keys.

## How it works

```
GnomeAI extension (Chrome side panel)
├── Hosted APIs ──────────────► OpenAI, Anthropic, Gemini, OpenRouter, ... (HTTPS + API key)
├── Local models ─────────────► Ollama (localhost:11434), LM Studio (127.0.0.1:1234)
└── Local bridge (Node.js) ───► http://127.0.0.1:4175
    ├── /chat ────────────────► qwen CLI (Qwen Code subscription)
    │                             └── BrowserOS neo MCP tools (real browser actions)
    ├── /local/codex/chat ────► codex CLI (ChatGPT subscription)
    ├── /local/claude/chat ───► claude CLI (Claude subscription)
    └── /v1/responses ────────► Codex-compatible Responses API backed by Qwen Code
```

Hosted and local-model providers talk to their endpoints directly from the
extension. Subscription providers (Qwen Code, ChatGPT, Claude) have no public
API key, so they go through a small local bridge that runs the corresponding
CLI on your machine and streams the answer back.

## Requirements at a glance

| Component | Needed for | Required? |
| --- | --- | --- |
| Chrome 116+ (or another Chromium browser with the side panel API: Edge, Brave, BrowserOS) | The extension itself | Yes |
| Node.js 20+ | The local bridge (`bridge/server.mjs`, no npm dependencies) | Only for subscription providers |
| [Qwen Code CLI](https://github.com/QwenLM/qwen-code) (`qwen`) | Default "Qwen Code Subscription" provider + BrowserOS tools | Only for that provider |
| [BrowserOS neo](https://github.com/browseros-ai/BrowserOS) | Real browser automation through MCP tools | Optional |
| Codex CLI (`codex`) | "OpenAI / ChatGPT Subscription" provider | Only for that provider |
| Claude Code CLI (`claude`) | "Anthropic / Claude Subscription" provider | Only for that provider |
| Ollama or LM Studio | Local model providers | Only for those providers |
| Brave Search API key | The Web search toggle | Optional |
| API keys for hosted providers | OpenAI, Anthropic, Gemini, OpenRouter, DeepSeek, Groq, Mistral, xAI, Together, Fireworks, Perplexity, Cohere | Per provider |

Nothing needs to be built: the extension is plain Manifest V3 JavaScript and
the bridge is a single Node.js file using only built-in modules.

## Install the extension

1. Clone or download this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Select **Load unpacked** and choose the `GnomeAI-Web` directory.
5. Open **Extension options** and choose a provider.
6. Add the provider API key if required, then select or fetch a model.
7. Save and open the sidebar with `Ctrl+Shift+Y`.

After changing files, select **Reload** on the extension card in
`chrome://extensions`.

## Supported providers

| Provider | What you need |
| --- | --- |
| Qwen Code Subscription (default) | Local bridge + `qwen` CLI signed in with a Qwen subscription |
| OpenAI | API key from platform.openai.com |
| OpenAI / ChatGPT Subscription | Local bridge + `codex` CLI signed in with ChatGPT |
| Anthropic Claude | API key from console.anthropic.com |
| Anthropic / Claude Subscription | Local bridge + `claude` CLI signed in |
| Google Gemini | API key from Google AI Studio |
| OpenRouter | API key from openrouter.ai |
| DeepSeek | API key from platform.deepseek.com |
| Groq | API key from console.groq.com |
| Mistral AI | API key from console.mistral.ai |
| xAI Grok | API key from console.x.ai |
| Together AI | API key from api.together.xyz |
| Fireworks AI | API key from fireworks.ai |
| Perplexity | API key from perplexity.ai |
| Cohere | API key from dashboard.cohere.com |
| Ollama | Ollama running locally (`http://localhost:11434/v1`) |
| LM Studio | LM Studio local server (`http://127.0.0.1:1234/v1`) |
| Custom OpenAI-compatible | Any endpoint implementing `/chat/completions` and `/models` |

Each provider stores its endpoint, selected model, and API key separately.
Provider credentials are persisted in extension storage and survive extension
reloads. Requests to unknown custom domains require an explicit browser
permission grant.

## The local bridge (subscription providers)

The bridge lets the extension use CLI-based subscriptions that have no API
key. It listens on `http://127.0.0.1:4175`, accepts only extension origins,
and spawns the CLIs with your own user account and logins.

### 1. Install Node.js 20+

Any recent Node.js works (the bridge uses only built-in modules):

```bash
node --version   # v20 or newer
```

### 2. Run the bridge

Manually, from the repository directory:

```bash
node bridge/server.mjs
```

Or as a systemd user service (Linux). A unit file is included in
`bridge/gnomeai-bridge.service`; it contains example paths that you **must
adjust to your own user and checkout location** before installing:

```bash
mkdir -p ~/.config/systemd/user
cp bridge/gnomeai-bridge.service ~/.config/systemd/user/
# Edit the copy: WorkingDirectory, Environment=HOME, Environment=PATH,
# ExecStart (path to node and to bridge/server.mjs), ReadWritePaths.
systemctl --user daemon-reload
systemctl --user enable --now gnomeai-bridge.service
```

Verify it is up:

```bash
curl http://127.0.0.1:4175/health
```

### Bridge configuration

Environment variables (all optional):

| Variable | Default | Purpose |
| --- | --- | --- |
| `GNOMEAI_BRIDGE_HOST` | `127.0.0.1` | Listen address |
| `GNOMEAI_BRIDGE_PORT` | `4175` | Listen port |
| `QWEN_BIN` | `qwen` | Path to the Qwen Code CLI |
| `CODEX_BIN` | `codex` | Path to the Codex CLI |
| `CLAUDE_BIN` | `claude` | Path to the Claude Code CLI |

Endpoints:

- `GET /health` — bridge status
- `GET /models`, `GET /v1/models` — models reported by `qwen --list-models`
- `POST /chat` — Qwen Code subscription chat (NDJSON stream)
- `POST /local/codex/chat` — ChatGPT subscription chat via `codex exec`
- `POST /local/claude/chat` — Claude subscription chat via `claude -p`
- `POST /v1/responses` — Codex-compatible Responses API backed by Qwen Code

> **Note:** the Qwen Code provider runs a full local agent (with file-edit
> permissions in your home directory), not just a chat completion. The Codex
> provider runs read-only. Only use these providers on a machine you trust.

## Qwen Code subscription setup

1. Install the CLI:

   ```bash
   npm install -g @qwen-code/qwen-code
   ```

2. Run `qwen`, type `/auth`, and sign in with your Qwen subscription account.
3. Check that models are visible:

   ```bash
   qwen --list-models
   ```

4. Start the bridge (above) and pick **Qwen Code Subscription** in the
   extension options. No API key is needed.

If authentication expires, run `qwen` again and repeat `/auth`.

## BrowserOS neo (browser tools for the AI)

[BrowserOS](https://github.com/browseros-ai/BrowserOS) is an open-source
browser built for agents. **BrowserOS neo** (shipped as *BrowserClaw* on
Linux) is its agent companion: a real browser with a persistent profile and
your own logins, exposed to agents through a local MCP server. When GnomeAI
runs on the Qwen Code provider, the model can use these tools to open pages,
read content, click, fill forms, take screenshots, and more — in the agent
browser, not in the tab you are reading.

### 1. Install and run BrowserOS neo

Install BrowserOS from the project's releases
([github.com/browseros-ai/BrowserOS](https://github.com/browseros-ai/BrowserOS))
and keep it running. Its MCP connections page shows the local MCP endpoint
and lets you connect agents; the default endpoint is:

```
http://127.0.0.1:9010/mcp
```

### 2. Register the MCP server in Qwen Code

Add to `~/.qwen/settings.json`:

```json
{
  "mcpServers": {
    "browseros-neo": {
      "type": "http",
      "url": "http://127.0.0.1:9010/mcp"
    }
  }
}
```

Verify with:

```bash
qwen mcp list
```

Because the bridge spawns the same `qwen` installation, GnomeAI immediately
inherits these browser tools — no extra configuration in the extension.

### 3. (Optional) Register it in Codex too

If you also use the Codex CLI, add to `~/.codex/config.toml`:

```toml
[mcp_servers.browseros-neo]
url = "http://127.0.0.1:9010/mcp"
```

The browser must be running for the tools to work; if calls fail with
"browser session not connected", start BrowserOS neo and check its cockpit.

## ChatGPT subscription setup (Codex CLI)

1. Install the CLI:

   ```bash
   npm install -g @openai/codex
   ```

2. Sign in with your ChatGPT account:

   ```bash
   codex login
   ```

3. Start the bridge and pick **OpenAI / ChatGPT Subscription** in the
   extension options. The bridge runs `codex exec` in a read-only sandbox.

## Claude subscription setup (Claude Code CLI)

1. Install the CLI:

   ```bash
   npm install -g @anthropic-ai/claude-code
   ```

2. Run `claude` once and sign in with your Claude account.
3. Start the bridge and pick **Anthropic / Claude Subscription** in the
   extension options (models: `sonnet`, `opus`, `haiku`).

## Local models

### Ollama

```bash
# Install from https://ollama.com, then:
ollama pull llama3.1
ollama serve
```

Pick **Ollama** in the extension options and fetch the model list.

### LM Studio

Install [LM Studio](https://lmstudio.ai), load a model, and start its local
server (Developer tab, default `http://127.0.0.1:1234`). Pick **LM Studio**
in the extension options.

## Web search (Brave)

1. Get an API key from the [Brave Search API](https://brave.com/search/api/)
   dashboard (a free tier is available).
2. Enter the key in the extension options.
3. Enable the **Web** toggle in the sidebar to ground answers in fresh
   search results. Queries are sent to Brave only while the toggle is on.

## Privacy

- GnomeAI does not operate its own conversation server.
- Page content is sent only to the active provider when page context is enabled.
- Brave Search receives queries only when the Web option is enabled.
- API keys stay in `chrome.storage`; they are never included in page context.
- The local bridge binds to `127.0.0.1` and rejects non-extension clients.
- Requests to unknown custom domains require an explicit browser permission.

## Development

The extension has no build step and uses Manifest V3:

- `background.js` handles the native side panel, providers, page context, and streaming.
- `providers.js` defines provider endpoints and API styles.
- `panel.html`, `panel.css`, and `panel.js` implement the sidebar.
- `options.html`, `options.css`, and `options.js` implement settings.
- `content.js` extracts page content on demand.
- `search.js` implements Brave Search.
- `bridge/server.mjs` implements the local subscription bridge.
- `bridge/gnomeai-bridge.service` is an example systemd user unit.

## License

GPL-2.0 — see [LICENSE](LICENSE).
