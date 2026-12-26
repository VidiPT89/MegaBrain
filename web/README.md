# MegaBrain: hosted app

Multi-tenant version of MegaBrain: sign in with GitHub, add your own Gemini, Groq, OpenAI or Anthropic key, and get a hosted drop-in proxy plus a live savings dashboard. Gemini and Groq both have a free tier with no credit card required. Provider keys and cached answers are encrypted at rest, prompts are never stored, and everything is isolated by account. Personal tokens, streaming, a per-user rate limit, request history and a streaming playground are built in. The interface is in English and Portuguese, with light and dark themes. Next.js on Vercel, Postgres on Neon.

## Local setup

```bash
npm install
cp .env.example .env.local   # fill in the values below
node --env-file=.env.local scripts/migrate.ts   # create the tables
npm run dev
```

### Environment variables

| Variable | Where to get it |
|---|---|
| `DATABASE_URL` | Neon project → Connection string |
| `AUTH_SECRET` | Generate with `npx auth secret` |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | GitHub → Settings → Developer settings → OAuth Apps → New OAuth App. Callback URL: `http://localhost:3000/api/auth/callback/github` (or your deployed domain) |
| `MEGABRAIN_ENCRYPTION_KEY` | Long random string, encrypts stored API keys and cached answers. Changing it makes them unreadable |

`scripts/migrate.ts` creates and updates the tables, and is safe to run more than once. It needs Node 22.18+.

## Deploy (Vercel + Neon)

1. Create a Neon project, copy its connection string into `DATABASE_URL`.
2. Create a GitHub OAuth App for your production domain, add its callback URL.
3. Import this repo into Vercel, set the root directory to `web/`, and add all the environment variables above.
4. Deploy. Production builds update the database schema first (`vercel-build`); if that fails, the previous version stays live.

## Use it from your code

Create a personal token in Settings, then:

```bash
# OpenAI SDKs: base_url https://megabrain.ividi.dev/api/v1, api_key mb_...
# Claude Code and Anthropic SDKs:
export ANTHROPIC_BASE_URL=https://megabrain.ividi.dev/api
export ANTHROPIC_AUTH_TOKEN=mb_...
```

A specific model always goes to its own provider. The model `auto` picks the cheapest capable provider you have a key for, and moves to the next one if it fails.

## Screens

| Path | What it does |
|---|---|
| `/dashboard` | Savings, requests per day and how they were answered |
| `/playground` | Streaming chat that shows who answered, how fast, and whether it came from the cache |
| `/activity` | Searchable history of the last 200 requests |
| `/connect` | Personal tokens and ready-to-paste code |
| `/settings` | Provider keys, theme, language, cache and account |

Press ⌘K or Ctrl+K anywhere to jump to a page or action.

## Endpoints

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/chat/completions` | token or session | OpenAI-compatible proxy (Groq, Gemini, OpenAI) |
| POST | `/api/v1/messages` | token or session | Anthropic-compatible proxy |
| POST | `/api/v1/messages/count_tokens` | token or session | Anthropic token counting, passed through |
| GET | `/api/stats`, `/api/stats/timeseries`, `/api/requests` | session | Dashboard data |
| GET, POST, DELETE | `/api/settings/key` | session | Provider keys (never returned) |
| GET, POST, DELETE | `/api/settings/tokens` | session | Personal tokens (shown once, stored hashed) |
| GET | `/api/health` | none | Status for monitoring |
| DELETE | `/api/settings/data` | session | Clear the cache, or delete the account |

## Monitoring

`/api/health` reports the live commit, whether the database answers and how many server errors happened in the last 2 hours. Only the route and error type are stored. `.github/workflows/site.yml` checks it, together with the main routes, every hour and after each deploy; GitHub emails you when a check fails.

## Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
```
