## Why

`SearchInput` in `src/facilities/facilities.service.ts:10-16` declares `page: number` and `limit: number` as required fields, even though the only public caller — `SearchFacilitiesQueryDto` — already coerces both into the same defaults (`SEARCH.DEFAULT_PAGE = 1`, `SEARCH.DEFAULT_LIMIT = 20`) via `class-validator`. That asymmetry is a footgun: any internal consumer of `FacilitiesService.search` (a future job, a script, a unit test) has to remember the magic numbers itself, and forgetting them silently breaks pagination math (`offset = (undefined - 1) * undefined = NaN`). We want the service contract itself to be self-defaulting so the HTTP DTO and any non-HTTP caller can omit pagination and get the canonical first-page-of-20 behaviour.

## What Changes

- Make `page` and `limit` **optional** on `SearchInput` (`page?: number`, `limit?: number`) and resolve missing values to `SEARCH.DEFAULT_PAGE` (1) and `SEARCH.DEFAULT_LIMIT` (20) inside `FacilitiesService.search` before any pagination math, cache key hashing, or downstream calls.
- Keep the public HTTP contract **1-indexed** (`page >= 1`) and **non-breaking**: `SearchFacilitiesQueryDto` continues to default `page` to `1` and `limit` to `20`, the OpenAPI `default`/`minimum`/`maximum` annotations are unchanged in semantics, and clients that omit `page`/`limit` get exactly the same response as today.
- Update `FacilitiesController.search` to pass `query.page` and `query.limit` through unchanged — the controller already does this — and remove any expectation that the fields are populated.
- Refresh `@ApiPropertyOptional` annotations on `SearchFacilitiesQueryDto` so Swagger explicitly documents the defaults (`default: 1`, `default: 20`) and the defaulting behaviour ("omitted ⇒ first page of 20") in the description, since today the field-level `default` is set but the prose around pagination is silent.
- Update `FacilitiesService` unit tests to add cases that call `service.search` with `page`/`limit` omitted and assert the same response shape as `page: 1, limit: 20`.
- Update e2e coverage in `test/e2e/facilities.e2e-spec.ts` to assert the response when neither `page` nor `limit` is sent in the query string (`page === 1`, `pageSize === 20`).
- Audit `SearchInput` usages across the repo (`grep -nE 'service\.search\(|SearchInput'`) and confirm there are no non-HTTP callers; if any exist (e.g. a seed script), update them to take advantage of the new defaults or pass explicit values.

## Capabilities

### New Capabilities

- `facilities-search-pagination`: The pagination contract for `GET /facilities/search` and the underlying `FacilitiesService.search`. Defines that `page` is 1-indexed with default `1`, `limit` defaults to `20`, max `100`, both are optional at the service boundary, and the response always reports `page`, `pageSize`, `total`, and `hasMore`.

### Modified Capabilities

<!-- None — `openspec/specs/` is currently empty (no archived specs to delta). -->

## Impact

- **Files modified**:
  - `src/facilities/facilities.service.ts` — make `page`/`limit` optional on `SearchInput`, resolve defaults at the top of `search`/`searchUncached` (also affects `cache.hashSearchKey(input)` so the cache key is computed against the resolved values, not raw `undefined`).
  - `src/facilities/facilities.controller.ts` — no behavioural change; verify the call site still type-checks once `SearchInput` becomes partial.
  - `src/facilities/dto/search-facilities.query.dto.ts` — strengthen `@ApiPropertyOptional` description text; the `default`/`minimum`/`maximum` constraints stay numerically the same.
  - `src/facilities/facilities.service.spec.ts` — add "omitted page/limit" cases.
  - `test/e2e/facilities.e2e-spec.ts` — add a "no query params" pagination case.
- **Files unchanged**: `src/facilities/facilities.constants.ts` (defaults already correct), `src/facilities/dto/paginated-response.dto.ts`, `src/facilities/facilities.repository.ts` (no schema or query change), `src/facilities/tokenizer.ts`.
- **API surface**: No breaking change. OpenAPI emits the same min/max/default values; description prose becomes more explicit. Existing clients are unaffected.
- **Cache**: Cache keys are now derived from *resolved* (`page=1, limit=20`) inputs even if the caller omits them, so a previously-cached "explicit `page=1&limit=20`" entry will be a hit for a "no params" request and vice-versa. This is the intended invariant.
- **Tests**: All existing unit/e2e tests must remain green. New cases assert the defaulting end-to-end. `pnpm test`, `pnpm test:e2e`, and `pnpm exec tsc --noEmit` are the gating checks.
- **Risk**: Minimal. The HTTP boundary already defaults; we are aligning the inner service contract. The only behaviour change observable externally is more accurate Swagger documentation.
