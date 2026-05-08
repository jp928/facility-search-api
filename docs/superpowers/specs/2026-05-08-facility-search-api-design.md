# Facility Search API — Design Spec

**Date**: 2026-05-08
**Status**: Approved (pending user review of this written spec)
**Author**: Brainstorm session, Cursor agent + user

## 1. Goal & scope

A NestJS service that securely exposes facility search and detail endpoints over a MongoDB-backed catalogue of fitness facilities. The seed dataset is 100 records (`assets/facilities.json`); the system must be designed and demonstrated to perform well at 100,000+ facilities.

### Must-haves (from the brief)

1. Secure search by name with **partial / prefix matching** (e.g. `"City"` returns `"City Fitness Central"`).
2. Secure get-by-id returning name, address, amenities, and location coordinates.
3. Filter by amenities (e.g. only facilities with `"Pool"` AND `"Sauna"`).
4. Pagination on search.
5. Health check endpoint.
6. OpenAPI / Swagger documentation.
7. Rate limiting.
8. Caching layer for frequently accessed data.
9. Comprehensive tests.
10. Docker-compose-hosted MongoDB.
11. Thread-safe and memory-leak-free.
12. README that highlights how each must-have is achieved, with architecture and UML diagrams.
13. Honest evaluation of Elasticsearch vs full-text search.

### Out of scope (explicit)

- Real authentication / authorization (we adapt the provided `assets/auth.ts` mock).
- Multi-tenancy or per-user data scoping.
- Geospatial search (`$near`) — possible follow-up via `2dsphere` index on `location`.
- Mid-word substring matching (`"tness"` → `"Fitness"`) — would require full-character n-grams or Elasticsearch.
- Production deployment automation (Kubernetes manifests, CI/CD pipelines).

## 2. Decisions locked in during brainstorming

| Area | Decision | Rationale |
|---|---|---|
| Search engine | **MongoDB edge-n-gram autocomplete** (precomputed `searchTokens` array, multikey index) | Hits the partial-match requirement at 100k+, single container, no dual-write consistency. Elasticsearch is the right answer at multi-million docs; not at this scope. |
| Cache + rate-limit backend | **Redis** (one container) for both `cache-manager` and `@nestjs/throttler` | Production-shaped, scales horizontally, avoids in-process memory-leak concerns. |
| Code architecture | **Layered**: Controller → Service → Repository, one module per domain | Canonical NestJS, matches existing cursor rules (Repository pattern, DI, encapsulation). |
| Diagrams | Cursor `/canvas` for design discussion (lives outside repo); Mermaid CLI (`mmdc`) renders **committed PNGs** for the README; Mermaid source is deleted after render | Honors "do not persist the script that generates images". |
| Auth | Adapt `assets/auth.ts` `verifyToken` to Node (Buffer-based base64) and wrap in a global `AuthGuard` with a `@Public()` opt-out | Honors the provided mock; integrates as real NestJS-shaped auth. |
| Pagination | Offset-based: `?page=1&limit=20`, `limit` capped at 100 | Simple, Swagger-friendly, fine for autocomplete UX. |
| Amenity filter | AND semantics (`?amenities=Pool,Sauna` requires both) | Matches "find me a gym with Pool AND Sauna". |
| Search response | `id`, `name`, `address`, `score` only (coords + amenities live on the detail endpoint) | Keeps list payload light; brief says "name and address at minimum". |
| Sort | Search: relevance desc, name asc; filter-only: name asc | Predictable, testable. |
| Health | `@nestjs/terminus`, no auth, no throttle | Standard. |
| Validation | `class-validator` + global `ValidationPipe` (`whitelist`, `transform`, `forbidNonWhitelisted`) | NestJS canonical. |
| Logger | `nestjs-pino` with request IDs | Production-shaped. |
| Stack | Node 22 LTS, pnpm 9, NestJS 11 (latest stable), Mongoose 8, Jest, Supertest | "Latest stable" per brief. |

## 3. System architecture

```
                            ┌──────────────────────┐
                            │   Client (any HTTP)  │
                            └──────────┬───────────┘
                                       │  Bearer token
                                       ▼
                  ┌────────────────────────────────────┐
                  │     NestJS HTTP layer              │
                  │  - GlobalThrottlerGuard (Redis)    │
                  │  - AuthGuard  (mock token verify)  │
                  │  - ValidationPipe / ExceptionFilter│
                  └──────────┬─────────────────────────┘
                             ▼
        ┌──────────────────────────────────────────────────┐
        │   Controllers: Facilities / Health               │
        └──────────┬─────────────────────────┬─────────────┘
                   ▼                         ▼
       ┌────────────────────┐      ┌──────────────────────┐
       │ FacilitiesService  │      │  TerminusHealth      │
       │  - cache wrap      │      │  - mongo + redis     │
       │  - tokenize query  │      └──────────────────────┘
       └────────┬───────┬───┘
                │       │
                ▼       ▼
   ┌──────────────┐  ┌────────────────┐
   │ Facility     │  │ CacheService   │
   │ Repository   │  │ (Redis)        │
   │ (Mongoose)   │  └────────────────┘
   └─────┬────────┘
         ▼
   ┌──────────────┐
   │ MongoDB      │
   │ + indexes    │
   └──────────────┘
```

### Components

- **HTTP layer**: `@nestjs/throttler` (Redis storage) → global `AuthGuard` → controllers. `ValidationPipe` strict whitelist. RFC7807-ish `HttpExceptionFilter`. `nestjs-pino` for structured logs with request IDs.
- **Domain modules**: `AuthModule`, `FacilitiesModule`, `HealthModule`, `SeedModule` (one-shot CLI).
- **Persistence**: MongoDB via Mongoose. Single `facilities` collection with multikey indexes on `searchTokens` and `amenitiesLower`, plus a unique index on `id`.
- **Cache**: Redis via `@keyv/redis`. Two key spaces: `facility:detail:{id}` (300 s TTL) and `facility:search:{sha1(payload)}` (60 s TTL).

### Request flow — `GET /facilities/search?q=city&amenities=Pool`

1. Throttler checks Redis bucket (per-IP by default; per-user when authenticated).
2. AuthGuard verifies Bearer token via adapted mock; attaches `req.user`.
3. `ValidationPipe` parses & validates `SearchFacilitiesQueryDto`.
4. `FacilitiesController.search()` → `FacilitiesService.search(query)`.
5. Service builds cache key; `cacheManager.wrap(key, factory, ttl)` deduplicates concurrent misses.
6. Repository tokenizes the query into name terms (e.g. `["city"]`, or `["harbour","view"]` for multi-word) and runs `find({ $and: [{ searchTokens: { $in: nameTerms } }, { amenitiesLower: { $all: ['pool'] } }] })` with projection (`id`, `name`, `address`, `searchTokens`). Name terms are joined with `$in` (OR semantics, so partial matches still rank); the amenity filter is `$all` (AND semantics, so all required amenities are present).
7. Service computes per-doc relevance score = count of `nameTerms` present in `searchTokens`, sorts by `score desc, name asc`, paginates **post-score** (in-memory after a bounded fetch — see §4 for the bound), caches the page, returns `PaginatedSearchDto`.

## 4. Core algorithm — edge-n-gram tokenizer

### Indexing (write side, runs at seed time)

For each facility, normalize `name` and produce `searchTokens`:

1. Lowercase + Unicode NFD-normalize + strip diacritics.
2. Split on non-alphanumeric (`/[^\p{L}\p{N}]+/u`).
3. For each word, emit prefix grams of length `MIN_GRAM = 2 … MAX_GRAM = 10`. Words shorter than `MIN_GRAM` are kept whole.
4. Deduplicate.

`"City Fitness Central"` →
- words `["city","fitness","central"]`
- tokens `["ci","cit","city","fi","fit","fitn","fitne","fitnes","fitness","ce","cen","cent","centr","centra","central"]`

### Querying (read side)

1. Apply the same normalize+split to the user's `q` → query terms (e.g. `["city"]` or `["harbour","view"]`).
2. Each term is truncated to ≤ `MAX_GRAM` so a long typed term still matches a stored prefix.
3. MongoDB name predicate: `{ searchTokens: { $in: queryTerms } }` (OR semantics across query terms — a doc need only match one term to enter the candidate set, but multi-matching docs rank higher).
4. Combined with amenity filter (when present) via `$and`: `{ $and: [<name predicate>, { amenitiesLower: { $all: requestedAmenities } }] }`.
5. **Bounded candidate fetch**: pull at most `MAX_CANDIDATES = 1000` matching documents (projecting `id`, `name`, `address`, `searchTokens`). At 100k+ facilities this is the cap — beyond 1000 candidates the user should refine their query. The cap is documented in the README; if reached, it bounds `total` (so `hasMore=false` once paginated past it).
6. **In-service scoring**: for each candidate, `score = count of queryTerms present in searchTokens`. Sort `score desc, name asc`. Paginate. Discard `searchTokens` from the response payload.

**Why score is in service, not Mongo aggregation**: keeps the repository query simple and indexable; scoring 1000 candidates in JS is sub-millisecond. If the cap is ever raised meaningfully, switch to a `$setIntersection` aggregation expression.

### Storage cost at 100k facilities

Average 3 words × ~5 grams/word = ~15 tokens/doc; ~9 MB raw, ~30–50 MB indexed (multikey). Acceptable.

### Why this beats `$text` and beats raw regex

- `$text` is word-token only; "City" inside "Citys" wouldn't match — fails the partial-match requirement.
- Regex `/q/i` cannot use a B-tree index for substrings → full collection scan at 100k+.
- N-gram + multikey index → indexed `$in` lookup, sub-50 ms at 1M docs.

### Trade-offs (covered in README's Elasticsearch section)

- Per-word prefix matches are supported; mid-word substring (`"tness"` → `"Fitness"`) is **not**. Switching to full character n-grams (~3× index size) or Elasticsearch (`edge_ngram` + `ngram` analyzers, BM25, fuzziness) is the upgrade path if the product needs that.

## 5. Module / file layout

```
src/
├── main.ts                         # bootstrap, Swagger, pino, global filters/pipes
├── app.module.ts
├── config/
│   ├── configuration.ts            # typed config from env
│   └── validation.schema.ts        # Joi env validation
├── common/
│   ├── filters/http-exception.filter.ts
│   ├── decorators/public.decorator.ts
│   └── logger/logger.config.ts
├── auth/
│   ├── auth.module.ts
│   ├── auth.service.ts             # adapted verifyToken (Buffer-based)
│   ├── auth.guard.ts               # extracts Bearer, calls authService
│   ├── current-user.decorator.ts
│   └── auth.types.ts
├── facilities/
│   ├── facilities.module.ts
│   ├── facilities.controller.ts    # GET /facilities/search, GET /facilities/:id
│   ├── facilities.service.ts
│   ├── facilities.repository.ts
│   ├── tokenizer.ts                # pure: tokenize(name) / tokenizeQuery(q)
│   ├── schemas/facility.schema.ts
│   ├── dto/
│   │   ├── search-facilities.query.dto.ts
│   │   ├── facility-summary.dto.ts
│   │   ├── facility-detail.dto.ts
│   │   └── paginated-response.dto.ts
│   └── facilities.constants.ts     # MIN_GRAM, MAX_GRAM, MAX_CANDIDATES, cache TTLs
├── health/
│   ├── health.module.ts
│   └── health.controller.ts
└── seed/
    ├── seed.module.ts
    └── seed.command.ts             # `pnpm seed`: idempotent upsert from facilities.json
test/
├── unit/                           # tokenizer, service-with-mocked-repo, guard
├── integration/                    # repository against mongodb-memory-server
└── e2e/                            # full app via supertest, mongodb-memory-server + ioredis-mock
```

## 6. API contract

### `GET /health` — public, no rate limit

Terminus output: `{ status, info: { mongodb, redis, memory_heap }, error, details }`.

### `GET /facilities/search` — auth required, throttled

Query params (all optional):
- `q?: string` (1–100 chars) — partial name match
- `amenities?: string` (CSV, e.g. `Pool,Sauna`) — AND semantics
- `page?: number` (default 1, ≥1)
- `limit?: number` (default 20, max 100)

`200 PaginatedSearchDto`:
```json
{
  "data": [
    { "id": "facility-001", "name": "City Fitness Central", "address": "123 Market St, Sydney, NSW 2000", "score": 1 }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 7,
  "hasMore": false
}
```

Errors: `400` validation, `401` no/invalid token, `429` throttled.

### `GET /facilities/:id` — auth required, throttled

Path param: `id` (validated against `/^[A-Za-z0-9_-]{1,64}$/` to keep it safe and bounded; rejects path traversal and overly long inputs).

`200 FacilityDetailDto`:
```json
{
  "id": "facility-001",
  "name": "City Fitness Central",
  "address": "123 Market St, Sydney, NSW 2000",
  "location": { "latitude": -33.8703, "longitude": 151.208 },
  "amenities": ["Pool", "Sauna", "24/7 Access", "Yoga Classes"]
}
```

Errors: `400`, `401`, `404`, `429`.

OpenAPI generated by `@nestjs/swagger` from DTO decorators; served at `/docs`.

## 7. Caching strategy

**Library**: `cache-manager` v5 + `@keyv/redis`, registered globally via `CacheModule.registerAsync`. Service-level caching (not the HTTP `CacheInterceptor`) — explicit keys, observable cache hit/miss logs.

| Key | Source | TTL |
|---|---|---|
| `facility:detail:{id}` | `GET /facilities/:id` | 300 s |
| `facility:search:{sha1(canonical)}` | `GET /facilities/search` | 60 s |

The cache-key `canonical` form is `${normalizedQ}|${sortedAmenitiesCsv}|${page}|${limit}` — query lowercased+trimmed, amenities lowercased and sorted alphabetically. This guarantees the same logical request always produces the same key regardless of param order.
| `facility:meta:totalCount` (optional) | aggregate count | 60 s |

**Invalidation**: after `seed` (or any future write), `CacheService.invalidateFacilities()` runs `SCAN MATCH facility:*` + `UNLINK` in batches. The seed command awaits invalidation before exiting.

**Stampede protection**: `cacheManager.wrap()` deduplicates concurrent misses for the same key.

## 8. Authentication

The provided `assets/auth.ts` is browser-flavoured (`atob` / `btoa`, `localStorage`). We do not modify `assets/auth.ts`. Instead `src/auth/auth.service.ts` implements a Node-compatible `verifyToken` using `Buffer.from(b64, 'base64').toString('utf-8')` over the same payload shape (`{ user, exp }`).

Two intentional, documented enhancements over the mock:

1. **Enforce `exp`**: the mock encodes `exp` but never checks it; we reject tokens whose `exp < Date.now()` because that's the security contract of the field. The mock's existing token issuance still works (default 1 h validity).
2. **Strict structural validation**: the user payload is validated with `class-validator` against `User` (id, email, name, membershipType, memberSince) before being attached to `req.user`.

`AuthGuard` (registered as `APP_GUARD`):
1. Reads `Authorization: Bearer <token>`.
2. Calls `authService.verifyToken(token)`.
3. On success, attaches `user` to the request.
4. On any failure, throws `UnauthorizedException` with a generic message (no token-payload leakage).

`@Public()` decorator opts a route out (used for `/health` and `/docs`). `@CurrentUser()` decorator extracts the request user.

## 9. Performance, thread safety, memory hygiene

### Performance budgets (verified by load test)

- Search at 100k facilities: p95 ≤ 50 ms cold cache, ≤ 5 ms warm.
- Detail fetch at 100k: p95 ≤ 30 ms cold, ≤ 2 ms warm.
- Seeding 100k records: ≤ 30 s on a laptop (`insertMany` chunks of 5 000).

### Indexes

- `searchTokens: 1` (multikey)
- `amenitiesLower: 1` (multikey)
- `id: 1` unique

### Thread safety

- Node single-threaded JS event loop → no shared-mutable concerns in services.
- Mongoose connection pool is internally synchronized.
- `ioredis` command queue is atomic per command.
- The tokenizer is a pure function (no captured state) — safe under concurrency.

### Memory-leak avoidance

1. **Bounded cache** — every Redis key has a TTL; no in-process map of facilities.
2. **No closure-captured large arrays** — seed reads `facilities.json` once and streams chunks; no permanent reference held.
3. **No global singletons holding refs** — request-scoped or module-scoped via DI only.
4. **Bounded throttler buckets** — Redis throttler keys auto-expire.
5. **Bounded result pages** — `limit` capped at 100 by the DTO.
6. **Heap health indicator** — terminus `MemoryHealthIndicator` (300 MB heap threshold).
7. **Graceful shutdown** — `app.enableShutdownHooks()` so Mongo and Redis close cleanly.

## 10. Testing strategy

| Layer | Tool | What it covers |
|---|---|---|
| Unit | Jest | `tokenizer` (golden-input table), `FacilitiesService` (mocked repo + cache), `AuthGuard` (mocked authService), `HttpExceptionFilter` |
| Integration | Jest + `mongodb-memory-server` | `FacilityRepository`: indexes are created, search returns expected shapes, AND-amenity filter is correct, pagination math is correct |
| e2e | Jest + `supertest` + `mongodb-memory-server` + `ioredis-mock` | Full app: 401 unauth, 200 search happy paths (single term, multi-term, amenity filter, pagination), 404 detail, 429 throttle, `/health` |

**Coverage targets** (Jest config): lines ≥ 85 %, branches ≥ 80 %; `tokenizer` and `FacilitiesService` ≥ 95 %.

**Test data**

- Unit/integration: 20-facility fixture for stability.
- e2e: real `assets/facilities.json` (100 records).
- Load test: `scripts/loadtest.ts` seeds 100 000 deterministic synthetic facilities (faker with fixed seed) and runs autocannon. Documented but not required for CI.

## 11. Diagrams workflow

Two diagrams will live in the README:

1. **Architecture diagram** — components and request flow (the box diagram in §3, polished).
2. **UML diagram** — domain class diagram (`Facility`, DTOs, `FacilitiesService`, `FacilitiesRepository`, `AuthGuard`, `CacheService`).

Workflow:

1. **Design phase (in-IDE)** — Cursor canvases at `~/.cursor/projects/<workspace>/canvases/architecture.canvas.tsx` and `domain-uml.canvas.tsx` for live discussion. Outside the repo path; not persisted to git.
2. **Render phase** — write Mermaid source to `tmp/architecture.mmd` and `tmp/domain-uml.mmd`; run `pnpm dlx @mermaid-js/mermaid-cli -i tmp/<file>.mmd -o docs/images/<file>.png`; **delete** the `tmp/` directory.
3. **Repo artifacts** — only `docs/images/architecture.png` and `docs/images/domain-uml.png` are committed.

This honors "do not persist the script that generates images": only PNGs end up in git.

## 12. README structure

```
# Facility Search API

## Quick start
   - prerequisites, docker compose up, pnpm install, pnpm seed, pnpm start:dev, curl examples
## Architecture
   - architecture.png + 2 paragraphs
## How the Must-haves are achieved
   - Search by name with partial match     (n-gram tokenizer; link to tokenizer.ts)
   - Get facility by id                    (cache-aside; link to service)
   - Filter by amenities                   (multikey index + $all)
   - Pagination                            (DTO with caps, total + hasMore)
   - Health check                          (terminus, link to controller)
   - OpenAPI                               (link to /docs)
   - Rate limiting                         (Redis-backed throttler; per-IP defaults)
   - Caching                               (Redis, key strategy + TTL table)
   - Performance at 100k+                  (n-gram index sizing, p95 numbers, load-test script)
   - Thread safety & memory hygiene        (the bullet list from §9)
## Domain model
   - domain-uml.png
## API reference
   - link to /docs + curl examples
## Search engine evaluation
   - Mongo n-gram vs Elasticsearch table + recommendation + when to switch
## Testing
   - how to run unit / integration / e2e / load
## Configuration
   - env vars table
## Project layout
   - the §5 tree, abridged
```

## 13. Repo & dev workflow

`docker-compose.yml`: services `mongo:7` and `redis:7-alpine`, both with volumes. The API is run from host with hot reload during development; a multi-stage `Dockerfile` is also included.

**Scripts** (`package.json`):

- `start:dev` — Nest watch mode
- `seed` — runs `seed.command.ts` to upsert from `assets/facilities.json`
- `seed:large` — generates and inserts 100 000 deterministic synthetic facilities
- `test`, `test:integration`, `test:e2e`, `test:cov`
- `loadtest` — autocannon against running server
- `build`, `start:prod`
- `lint`, `format`

**Configuration** (12-factor): env vars validated at boot via Joi:

- `PORT`
- `MONGO_URL`
- `REDIS_URL`
- `THROTTLE_TTL`, `THROTTLE_LIMIT`
- `LOG_LEVEL`
- `NODE_ENV`

`.env.example` is committed; `.env` is git-ignored.

## 14. Acceptance criteria

The implementation is complete when:

1. `docker compose up && pnpm install && pnpm seed && pnpm start:dev` brings the API up healthy.
2. `GET /health` returns 200 with both `mongodb` and `redis` indicators up.
3. `GET /facilities/search?q=city` returns `City Fitness Central` (and any other "city"-prefixed words in any name) with valid pagination metadata.
4. `GET /facilities/search?amenities=Pool,Sauna&page=1&limit=10` returns only facilities containing **both** Pool and Sauna.
5. `GET /facilities/:id` returns the full detail shape; missing id returns 404.
6. Unauthenticated requests to `/facilities/*` return 401; valid mock token returns 200.
7. Throttler returns 429 when the configured limit is exceeded.
8. `pnpm test` passes with coverage ≥ 85 % lines / 80 % branches.
9. `pnpm seed:large && pnpm loadtest` shows search p95 ≤ 50 ms cold and ≤ 5 ms warm.
10. README is complete, with both architecture and UML PNGs rendered, and the "Must-haves" table linking each requirement to the file/line where it is implemented.
11. No Mermaid `.mmd` source, no `tmp/` directory, and no `.canvas.tsx` files exist anywhere inside the repo.
