# facilities-search-pagination Specification

## Purpose
TBD - created by archiving change default-search-input-pagination. Update Purpose after archive.
## Requirements
### Requirement: Default values SHALL apply when pagination parameters are omitted

The system SHALL treat `page` and `limit` as optional inputs to facility search at every layer (HTTP query string and `FacilitiesService.search`). When either is omitted (or transmitted as `undefined`/`null`), the system SHALL substitute the canonical defaults from `SEARCH.DEFAULT_PAGE` and `SEARCH.DEFAULT_LIMIT` BEFORE any pagination math, cache-key hashing, or response construction takes place. The substitution SHALL occur at exactly one canonical resolution point per call.

#### Scenario: HTTP request omits both `page` and `limit`

- **WHEN** a client issues `GET /facilities/search?q=city` with no `page` and no `limit` query parameters
- **THEN** the system responds `200 OK` with `body.page === 1`, `body.pageSize === 20`, and `body.data.length === min(body.total, 20)`

#### Scenario: HTTP request omits only `limit`

- **WHEN** a client issues `GET /facilities/search?page=2` (no `limit`)
- **THEN** the system responds `200 OK` with `body.page === 2` and `body.pageSize === 20`

#### Scenario: HTTP request omits only `page`

- **WHEN** a client issues `GET /facilities/search?limit=50` (no `page`)
- **THEN** the system responds `200 OK` with `body.page === 1` and `body.pageSize === 50`

#### Scenario: Service caller omits `page` and `limit` from `SearchInput`

- **WHEN** a caller invokes `FacilitiesService.search({ q: 'a', amenities: [] })` with no `page` and no `limit` properties
- **THEN** the resolved input observed by `searchUncached` and by `CacheService.hashSearchKey` MUST have `page === 1` and `limit === 20`
- **AND** the returned `PaginatedResponseDto` MUST have `page === 1` and `pageSize === 20`

### Requirement: Pagination MUST remain 1-indexed and constrained

The HTTP pagination contract SHALL remain 1-indexed. The system SHALL reject `page < 1` and `limit < 1` or `limit > 100` at the HTTP boundary with `400 Bad Request`. `SEARCH.DEFAULT_PAGE` SHALL be `1` and `SEARCH.DEFAULT_LIMIT` SHALL be `20`. The maximum permissible `limit` SHALL be `SEARCH.MAX_LIMIT` (`100`).

#### Scenario: Explicit `page=1&limit=20` matches the no-params response

- **WHEN** a client issues `GET /facilities/search?q=city&page=1&limit=20` and a separate `GET /facilities/search?q=city`
- **THEN** the two responses MUST be identical in shape (same `data`, `page`, `pageSize`, `total`, and `hasMore`)

#### Scenario: Limit exceeds the configured maximum

- **WHEN** a client issues `GET /facilities/search?limit=999`
- **THEN** the system responds `400 Bad Request` with an `ErrorResponseDto` payload

#### Scenario: Page is below 1

- **WHEN** a client issues `GET /facilities/search?page=0`
- **THEN** the system responds `400 Bad Request` (rejected by `@Min(1)`); `0` is NOT treated as a request for defaults

### Requirement: Cache keys MUST be invariant under default substitution

When two `FacilitiesService.search` calls differ only in whether they explicitly provided the default `page` / `limit` versus omitting them, the system SHALL produce identical cache keys. Default resolution MUST happen before `CacheService.hashSearchKey` is called.

#### Scenario: Same cache key for omitted vs. explicit defaults

- **WHEN** the service is invoked with `{ q: 'x', amenities: [] }` and separately with `{ q: 'x', amenities: [], page: 1, limit: 20 }`
- **THEN** `CacheService.hashSearchKey` MUST receive equal `{ q, amenities, page, limit }` objects in both calls
- **AND** the resulting cache key string MUST be byte-equal in both calls

#### Scenario: Different page yields a different cache key

- **WHEN** the service is invoked with `{ q: 'x', amenities: [], page: 1, limit: 20 }` and with `{ q: 'x', amenities: [], page: 2, limit: 20 }`
- **THEN** the cache keys MUST differ

### Requirement: OpenAPI documentation SHALL describe the defaulting behaviour

The Swagger/OpenAPI document for `GET /facilities/search` SHALL declare `page` and `limit` as optional query parameters and SHALL state, in human-readable description text, the default values applied when they are omitted. The documented `default`, `minimum`, and `maximum` values for `page` and `limit` SHALL match the runtime values defined in `SEARCH.DEFAULT_PAGE`, `SEARCH.DEFAULT_LIMIT`, and `SEARCH.MAX_LIMIT`.

#### Scenario: Inspecting the generated OpenAPI document

- **WHEN** a developer inspects `/api-docs-json` (or the corresponding generated schema) for the `GET /facilities/search` operation
- **THEN** the `page` parameter MUST be marked optional with `default: 1`, `minimum: 1`, and a description that names "1-indexed" and "default 1"
- **AND** the `limit` parameter MUST be marked optional with `default: 20`, `minimum: 1`, `maximum: 100`, and a description that names "default 20" and "max 100"

### Requirement: Existing pagination behaviour SHALL remain unchanged for explicit values

When a caller passes explicit `page` and `limit` values within the allowed range, the system SHALL behave exactly as it does today: offset is computed as `(page - 1) * limit`, results are sliced from the scored candidate list, the response echoes the requested `page` and `limit` as `page` / `pageSize`, and `hasMore` is `true` iff `offset + limit < total`.

#### Scenario: Explicit second page of size 2

- **WHEN** a client issues `GET /facilities/search?amenities=Pool&page=2&limit=2`
- **THEN** the response has `body.page === 2`, `body.pageSize === 2`, `body.data.length <= 2`, and `body.hasMore` is a boolean reflecting whether further pages exist

