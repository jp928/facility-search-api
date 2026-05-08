# Facility Search API

A NestJS service that searches and retrieves fitness facilities at scale, designed for 100,000+ records with sub-50 ms cold-cache search latency.

![Architecture](docs/images/architecture.png)

## Quick start

Prerequisites: Node 22, pnpm 9, Docker.

```bash
# 1. Start MongoDB + Redis (blocks until both healthchecks pass)
make up

# 2. Install dependencies
pnpm install

# 3. Run the API in watch mode
make dev        # or: pnpm run dev
```

Once running, open [`http://localhost:3000`](http://localhost:3000) — it redirects to the **Swagger playground** at `/docs`, where you can authorize once and try every endpoint interactively. The OpenAPI spec is also served as machine-readable [`/docs/openapi.json`](http://localhost:3000/docs/openapi.json) and [`/docs/openapi.yaml`](http://localhost:3000/docs/openapi.yaml).

The Node.js process runs on the host; only datastores live in containers. `make dev` additionally copies `.env.example` to `.env` if missing, runs `pnpm seed`, and re-checks the stack — running steps 1 and 2 first is the recommended path on a fresh clone, but `make dev` alone is enough on subsequent runs.

### Available make targets

```text
make            # show this list
make dev        # full bootstrap + watch mode (default loop)
make up         # start mongo + redis (block until healthy)
make down       # stop mongo + redis (volumes preserved)
make seed       # run pnpm seed against the running stack
make test       # unit tests
make test-e2e   # e2e tests (needs elevated perms for mongodb-memory-server)
make lint       # eslint --fix
make clean      # remove dist/, coverage/, tmp/, *.tsbuildinfo
```

Smoke test:

```bash
TOKEN=$(node -e "
  const u={id:'u-1',email:'a@b.c',name:'X',membershipType:'premium',memberSince:'2024-01-01'};
  const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64');
  const p=Buffer.from(JSON.stringify({user:u,exp:Date.now()+3600000})).toString('base64');
  console.log(h+'.'+p+'.sig');
")
curl -s "http://localhost:3000/facilities/search?q=city" -H "Authorization: Bearer $TOKEN" | jq
curl -s "http://localhost:3000/facilities/facility-001" -H "Authorization: Bearer $TOKEN" | jq
```

## How the must-haves are achieved

| Must-have | Where it lives | How |
|---|---|---|
| **Search by name with partial matching** | [`src/facilities/tokenizer.ts`](src/facilities/tokenizer.ts), [`src/facilities/facilities.repository.ts`](src/facilities/facilities.repository.ts) | Edge n-grams (length 2–10) per word are precomputed at seed time and stored in `searchTokens`. A multikey index on `searchTokens` turns substring/prefix lookups into indexed `$in` queries — sub-50 ms at 100k+ records. |
| **Get facility by id** | [`src/facilities/facilities.service.ts`](src/facilities/facilities.service.ts), [`src/facilities/facilities.controller.ts`](src/facilities/facilities.controller.ts) | Cache-aside via `CacheService.wrap` (5 min TTL). 404 on miss; payload validated by DTO. |
| **Filter by amenities (AND)** | [`src/facilities/facilities.repository.ts`](src/facilities/facilities.repository.ts) | `amenitiesLower: { $all: [...] }` with a multikey index on `amenitiesLower`. Combined with the name predicate via `$and`. |
| **Pagination** | [`src/facilities/dto/search-facilities.query.dto.ts`](src/facilities/dto/search-facilities.query.dto.ts), [`facilities.service.ts`](src/facilities/facilities.service.ts) | Offset-based, `limit` capped at 100. Response includes `page`, `pageSize`, `total`, `hasMore`. |
| **Health check** | [`src/health/health.controller.ts`](src/health/health.controller.ts) | `@nestjs/terminus` with `mongodb`, `redis`, and `memory_heap` indicators. Public route. |
| **OpenAPI / Swagger** | [`src/main.ts`](src/main.ts) + DTO decorators | `@nestjs/swagger` builds the spec from `@ApiProperty` and controller decorators. Served at `/docs`. |
| **Rate limiting** | [`src/app.module.ts`](src/app.module.ts) | `@nestjs/throttler` registered globally (`APP_GUARD`) with `@nest-lab/throttler-storage-redis` so buckets survive restarts and shard across instances. Defaults: 120 req / 60 s. |
| **Caching** | [`src/cache/cache.service.ts`](src/cache/cache.service.ts) | Redis via `@keyv/redis`. Keys: `facility:detail:{id}` (300 s) and `facility:search:{sha1(canonical)}` (60 s). Stampede protection via `cache-manager`'s `wrap`. |
| **Performance at 100k+** | [Search engine evaluation](#search-engine-evaluation-mongodb-n-gram-vs-elasticsearch) below | n-gram index ~30–50 MB at 100k facilities. Index-backed lookup keeps p95 sub-50 ms. |
| **Thread safety & memory hygiene** | [Architecture](#architecture) | Tokenizer is a pure function (no shared state); cache TTLs bound memory; DTO bounds page size; terminus heap indicator (300 MB threshold); graceful shutdown via `enableShutdownHooks()` and `OnModuleDestroy` in `HealthController` to release Redis handles. |

## Architecture

The service is layered: `Controller → Service → Repository`, one module per domain. Search uses a precomputed edge-n-gram array indexed via Mongo multikey, so partial matches stay sub-50 ms even at 100k+ documents. A single Redis instance backs both the cache (`cache-manager` + `@keyv/redis`) and the rate limiter (`@nest-lab/throttler-storage-redis`).

Authentication is a Bearer-token guard registered globally as `APP_GUARD`. The token verification is adapted from `assets/auth.ts` (browser-flavoured) to a Node-compatible implementation that additionally enforces `exp` and validates the user payload before attaching it to the request.

Errors are normalised by a global `HttpExceptionFilter` to RFC 7807-style bodies (`type` / `title` / `status` / `detail` / `instance`). Terminus health payloads pass through unchanged so operators retain per-indicator diagnostics.

## Domain model

![Domain UML](docs/images/domain-uml.png)

## API reference

Interactive playground at [`/docs`](http://localhost:3000/docs) — bearer auth persists across reloads, request durations are surfaced inline, and operations are filterable. Spec also exported as [`/docs/openapi.json`](http://localhost:3000/docs/openapi.json) / [`/docs/openapi.yaml`](http://localhost:3000/docs/openapi.yaml).

> **Production:** Swagger UI and the `/` → `/docs` redirect are **disabled when `NODE_ENV=production`** so the API surface, schema, and "Try it out" form aren't exposed to public traffic. The startup log emits `Swagger UI disabled (NODE_ENV=production)` to make the gate auditable.

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/` | Public | Redirects to `/docs` |
| GET | `/health` | Public | Mongo + Redis + heap indicators |
| GET | `/facilities/search` | Bearer | `q`, `amenities`, `page`, `limit` |
| GET | `/facilities/:id` | Bearer | Full facility detail |

## Search engine evaluation: MongoDB n-gram vs Elasticsearch

| Option | Partial-match quality | Perf at 100k+ | Infra cost | Verdict |
|---|---|---|---|---|
| MongoDB `$text` index | Word-token only — fails the partial-match requirement | Fast | Free, single container | Rejected |
| MongoDB regex `/^q/i` | Prefix only; substring is full-collection scan | Fast for prefix; degrades for substring at 100k+ | Free | Rejected |
| **MongoDB n-gram (chosen)** | Per-word prefix substring | Sub-50 ms at 100k+, ~30–50 MB index | Free, single container | **Selected** |
| Elasticsearch | Best in class — `edge_ngram` + `ngram` + BM25 + fuzzy | Excellent | Heavy (~1 GB RAM) + dual-write sync | Right answer at multi-million docs, not 100k |

When to switch to Elasticsearch:

- Catalogue grows past ~5 M records.
- Mid-word substring matching becomes a requirement (`tness` → `Fitness`).
- Relevance ranking needs BM25 / typo tolerance / synonyms.

## Testing

```bash
pnpm test           # unit tests (tokenizer, repo, service, auth, cache)
pnpm test:cov       # with coverage
pnpm test:e2e       # full-app supertest scenarios (auth, facilities, throttler, health)
```

## Configuration

| Env | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `MONGO_URL` | `mongodb://localhost:27017/facility-search` | Mongo connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis URL (cache + throttler) |
| `LOG_LEVEL` | `info` | pino level |
| `THROTTLE_TTL` | `60` | seconds per bucket |
| `THROTTLE_LIMIT` | `120` | requests per bucket |

## Project layout

```
src/
├── auth/              guard, service, decorators
├── cache/             Redis-backed cache wrap with key hashing
├── common/            global filter, public decorator, logger config
├── config/            typed configuration + Joi validation
├── facilities/        controller, service, repository, schema, DTOs, tokenizer
├── health/            terminus controller
└── seed/              `pnpm seed` command
```

## Editor tooling

The repo ships three TypeScript project files with deliberate roles — please do not consolidate them:

- `tsconfig.json` — base config, the IDE's default project for `src/` source files.
- `tsconfig.build.json` — production compile path (`pnpm build`). Excludes `**/*.spec.ts` and `test/` so spec files never reach `dist/`.
- `tsconfig.spec.json` — IDE-only project that explicitly includes `src/**/*` and `test/**/*` plus jest types. Without this, Cursor / VSCode's TypeScript Server picks the build config for spec files (which excludes them) and reports spurious `Cannot find module` errors on the first import line of every test.

If a freshly-cloned IDE still shows red squiggles on a spec import, run `Cmd+Shift+P → TypeScript: Restart TS Server`.

## License

MIT.
