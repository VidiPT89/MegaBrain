<img src="https://raw.githubusercontent.com/VidiPT89/MegaBrain/main/docs/icon/megabrain-logo.png" alt="" width="140">

# MegaBrain

> A drop-in OpenAI/Anthropic-compatible proxy that cuts LLM spend: response caching, cost-tier routing with automatic failover, native prompt caching, and a live savings dashboard.

[![CI](https://github.com/VidiPT89/MegaBrain/actions/workflows/ci.yml/badge.svg)](https://github.com/VidiPT89/MegaBrain/actions/workflows/ci.yml)

[Report Bug](https://github.com/VidiPT89/MegaBrain/issues) · [Request Feature](https://github.com/VidiPT89/MegaBrain/issues)

**Hosted version:** a multi-tenant web app (sign in with GitHub, bring your own key) runs at [megabrain.ividi.dev](https://megabrain.ividi.dev). The code lives in [`web/`](web/), see [web/README.md](web/README.md) to run or deploy it.

**iPhone and iPad app:** a native SwiftUI app in [`ios/`](ios/) brings the same routing, cache and savings to your phone, with Apple's on-device model as the free tier. No account and no server ([privacy policy](ios/PRIVACY.md)).

![MegaBrain dashboard](docs/dashboard.jpg)

Point an OpenAI or Anthropic SDK's `base_url` at MegaBrain instead of the real provider, no other code change. A request identical to an earlier one is answered from the cache. On `/v1/chat/completions`, anything else is classified into a cost tier and sent to the cheapest provider that can serve it: a local Ollama model, a free tier (Groq, Gemini), or a paid one. If that provider is down or refuses the request, the next one takes over. A live dashboard shows what that saved.

## 📦 What's Inside

- 🔌 Drop-in proxy: `/v1/chat/completions` (OpenAI) and `/v1/messages` (Anthropic), streaming included. Other `/v1/*` endpoints pass through untouched, so tools like Claude Code work too
- 🧠 Response cache: keyed on the whole request (model, system prompt, history, images, parameters), so two different requests never share an answer. Similarity matching is available as an opt-in
- 🎯 Cost-tier router: classifies each request as `local` / `mid` / `premium` and tries providers from cheapest to most expensive, moving on when one fails. Requests with tools, images or structured output never go to a small model
- ⚡ Native Anthropic prompt caching: tags the system prompt and the end of the previous turn with `cache_control`, unless the client already manages its own breakpoints
- 📊 Live dashboard: estimated dollars and tokens saved, cache hit rate, tier and provider distribution
- 🔒 Local by default: listens on `127.0.0.1` only and refuses requests from other websites
- 🌗 English / Portuguese and system / light / dark theme, in Settings
- 💻 `megabrain ask "..."` answers in the terminal through the same cache and routing, and `megabrain stats` shows what you saved
- 🆓 Works fully offline and free against a local Ollama instance, no API key needed

## 🛠️ Tech Stack

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat&logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=flat&logo=vitest&logoColor=white)

| Category | Technology |
|---|---|
| Runtime | Node.js, plain `node:http`, no framework dependency |
| Language | TypeScript |
| Cache | SHA-256 of the canonical request; optional similarity matching with Ollama embeddings |
| Dashboard | Vanilla HTML/CSS/JS, no external requests |
| Tests | Vitest, including the real HTTP server against a fake provider |

## 🏗️ Architecture

```
MegaBrain/
├── src/
│   ├── proxy/          # OpenAI/Anthropic-compatible drop-in proxy
│   ├── core.ts         # Routing, cache key, response parsing, prices (mirrored to web/lib/core.ts)
│   ├── cache/          # Exact + optional similarity cache
│   ├── router/         # Provider order and failover per tier
│   ├── stats/          # Savings tracker
│   ├── storage/        # Atomic JSON files shared between processes
│   ├── dashboard/      # Live stats dashboard
│   ├── cli.ts
│   └── index.ts
├── web/                  # Hosted multi-tenant version (Next.js on Vercel, Postgres on Neon)
├── ios/                  # Native iPhone and iPad app (SwiftUI)
├── docs/
├── tests/
├── LICENSE
└── README.md
```

### Why these choices

- **Exact cache by default**: matching prompts by similarity saves more on paper, but "2 + 2" and "9 * 7", or "euros to dollars" and "dollars to euros", look almost identical to a similarity score. A wrong cached answer costs more than a repeated call. Tool calls and truncated answers are never cached.
- **Similarity matching as an opt-in**: `MEGABRAIN_SEMANTIC_CACHE=true` also matches reworded single questions, only within the same model, system prompt and parameters, and only when numbers, operators, negations and word order are the same. It needs Ollama embeddings (without them, only case, punctuation and articles may differ) and is still a heuristic.
- **Failover instead of a single choice**: the cheapest provider is often a laptop or a free tier, so it will be unavailable at times. The request then moves up to the next provider rather than failing.
- **Native provider prompt caching for long conversations**: the provider matches an exact prefix on its side, so there is no risk of mixing up conversations.
- **One shared core, two copies**: the hosted app deploys only `web/`, so `src/core.ts` is copied there with `npm run sync:core`. A test fails if the copies differ.
- **`node:http` over a framework**: the proxy is a thin pass-through with a handful of routes; a framework would add a dependency and startup cost for no real benefit here.

## 🌐 API

```
Proxy (port 8787)
POST /v1/chat/completions   OpenAI-compatible, cache + tier routing + failover
POST /v1/messages           Anthropic-compatible, cache + native prompt caching
ANY  /v1/*                  Passed through to the provider unchanged

Dashboard (port 4321)
GET  /                      Live dashboard UI
GET  /api/stats             JSON savings snapshot
```

Per-request headers: `x-megabrain-cache: off` skips the cache, and `x-megabrain-route: off | local | mid | premium` keeps your own model or forces a tier. Responses carry `x-megabrain-cache`, `x-megabrain-tier` and `x-megabrain-provider`.

## 🚀 How to Run

**Prerequisites:** Node.js 22+, and either an OpenAI/Anthropic API key or [Ollama](https://ollama.com) running locally for a fully free setup.

```bash
git clone https://github.com/VidiPT89/MegaBrain.git
cd MegaBrain
npm install
npm run build
npm test
```

**Fully free, one command** (requires Ollama with any chat model pulled, e.g. `ollama pull qwen2.5-coder:7b`):

```bash
npm start
```

With no keys in `.env`, everything goes to Ollama. If the configured model is not installed, the lightest installed one is used.

Boots Ollama if it isn't already running, then the proxy and the dashboard, and opens `http://localhost:4321`.

**With a paid provider:**

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env
node dist/cli.js proxy 8787
node dist/cli.js dashboard 4321
```

**Or install the CLI globally:**

```bash
npm install -g megabrain-cli
megabrain init     # detects Ollama, writes a working .env
megabrain start    # proxy + dashboard, opens the browser
megabrain doctor   # checks Ollama, models, keys and ports
```

Point your app's `base_url` at `http://localhost:8787` instead of the real provider, no other code change.

**With Claude Code:** `ANTHROPIC_BASE_URL=http://localhost:8787 claude`

### Configuration

Read from `.env` in the current folder, then from `~/.megabrain/.env`.

| Variable | Default | Purpose |
|---|---|---|
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | | Used when the client does not send its own key |
| `MEGABRAIN_GROQ_API_KEY`, `MEGABRAIN_GEMINI_API_KEY` | | Free tiers, tried before a paid provider |
| `MEGABRAIN_LOCAL_MODEL`, `MEGABRAIN_GROQ_MODEL`, `MEGABRAIN_GEMINI_MODEL` | `qwen2.5-coder:7b`, `openai/gpt-oss-20b`, `gemini-3.8-flash` | Model used on each provider |
| `MEGABRAIN_PREMIUM_MODEL` | the client's model | Overrides the model on the paid provider |
| `MEGABRAIN_OPENAI_BASE_URL`, `MEGABRAIN_ANTHROPIC_BASE_URL`, `MEGABRAIN_LOCAL_BASE_URL` | official APIs, local Ollama | Any compatible endpoint |
| `MEGABRAIN_ROUTING` | `auto` | `off` always keeps the client's model |
| `MEGABRAIN_CACHE_TTL_HOURS` | `168` | How long answers are reused |
| `MEGABRAIN_DISABLE_CACHE`, `MEGABRAIN_DISABLE_PROMPT_CACHING` | `false` | Turn either cache off |
| `MEGABRAIN_SEMANTIC_CACHE` | `false` | Also match reworded questions (heuristic) |
| `MEGABRAIN_LANG` | `en` | `pt` shows the CLI in Portuguese |
| `MEGABRAIN_HOST` | `127.0.0.1` | Listen address. Anyone who can reach it can spend your keys |

Dollar savings are estimates: token usage reported by the provider, priced with the public price lists in `src/core.ts`, compared with the model the client asked for. Unknown models count as zero.

## ✅ Tests

```bash
npm test
```

The suite starts the real proxy against a fake provider and covers caching, failover, streaming, disconnects, header forwarding and access control, plus routing, cache-key and pricing rules. The hosted app has its own suite in `web/`, which runs its API routes against an embedded Postgres.

## 📄 License

MIT, see [LICENSE](LICENSE).

---

Developed by **David Arsénio Martins**
🌐 [ividi.dev](https://ividi.dev/) · 💻 [github.com/VidiPT89](https://github.com/VidiPT89/)
