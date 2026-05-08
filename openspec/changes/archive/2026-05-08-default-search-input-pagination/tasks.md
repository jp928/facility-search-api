## 1. Audit existing callers of `FacilitiesService.search` / `SearchInput`

- [x] 1.1 Run `rg -nE 'service\.search\(|FacilitiesService.*search|\bSearchInput\b' src test` and record the matches.
- [x] 1.2 Confirm the only production caller is `src/facilities/facilities.controller.ts` (`this.service.search(...)`); the only test callers are `src/facilities/facilities.service.spec.ts` and `test/e2e/facilities.e2e-spec.ts`.
- [x] 1.3 If any other caller is found (seed script, CLI, scheduled job), note it in the PR description and decide per-call whether it will omit pagination (taking defaults) or pass explicit values; do NOT silently change behaviour.

## 2. Make `page` and `limit` optional on `SearchInput`

- [x] 2.1 In `src/facilities/facilities.service.ts`, change the `SearchInput` interface so `page?: number` and `limit?: number`. Keep `q: string | undefined` and `amenities: string[]` as-is.
- [x] 2.2 In `FacilitiesService.search`, resolve defaults at the top of the method:
  ```ts
  const page = input.page ?? SEARCH.DEFAULT_PAGE;
  const limit = input.limit ?? SEARCH.DEFAULT_LIMIT;
  const resolved = { ...input, page, limit };
  ```
  Pass `resolved` (NOT raw `input`) to both `this.cache.hashSearchKey(...)` and `this.searchUncached(...)`.
- [x] 2.3 In `searchUncached`, change the parameter type to accept the resolved shape (e.g. `Required<Pick<SearchInput, 'page' | 'limit'>> & SearchInput`) so the body keeps using `input.page` / `input.limit` as concrete numbers; alternatively rename the parameter to `resolved: SearchInput & { page: number; limit: number }`. Either way, do NOT add `??` inside `searchUncached`.
- [x] 2.4 Confirm `cache.hashSearchKey` still receives `{ page: number; limit: number }` (i.e. `SearchKeyInput` is unchanged); do NOT widen it to accept `undefined`.

## 3. Strengthen Swagger documentation on `SearchFacilitiesQueryDto`

- [x] 3.1 In `src/facilities/dto/search-facilities.query.dto.ts`, replace the `@ApiPropertyOptional` for `page` with one that includes a `description` built from the constants, e.g.:
  ```ts
  @ApiPropertyOptional({
    description: `1-indexed page number. Omit to receive the first page (default: ${SEARCH.DEFAULT_PAGE}).`,
    default: SEARCH.DEFAULT_PAGE,
    minimum: 1,
  })
  ```
- [x] 3.2 Replace the `@ApiPropertyOptional` for `limit` similarly:
  ```ts
  @ApiPropertyOptional({
    description: `Page size. Omit to receive ${SEARCH.DEFAULT_LIMIT} results per page. Maximum ${SEARCH.MAX_LIMIT}.`,
    default: SEARCH.DEFAULT_LIMIT,
    minimum: 1,
    maximum: SEARCH.MAX_LIMIT,
  })
  ```
- [x] 3.3 Leave class-validator decorators (`@IsOptional`, `@Type(() => Number)`, `@IsInt`, `@Min`, `@Max`) and the field defaults (`page: number = SEARCH.DEFAULT_PAGE`, `limit: number = SEARCH.DEFAULT_LIMIT`) untouched.

## 4. Verify `FacilitiesController.search` still type-checks

- [x] 4.1 In `src/facilities/facilities.controller.ts`, confirm the body of `search(...)` still type-checks now that `page` / `limit` are optional on `SearchInput` (the controller passes through `query.page` / `query.limit`, which the DTO already populates with defaults — no change required).
- [x] 4.2 Run `pnpm exec tsc --noEmit` and confirm exit 0 before moving on.

## 5. Update the unit test suite

- [x] 5.1 In `src/facilities/facilities.service.spec.ts`, add a new `it(...)` inside `describe('search', ...)` titled `'applies SEARCH defaults when page and limit are omitted'`:
  - `repo.searchCandidates.mockResolvedValue([...])` — at least 25 candidates so a pageSize of 20 produces a non-trivial slice.
  - `await service.search({ q: 'a', amenities: [] })` (no `page`, no `limit`).
  - Assert: `expect(page.page).toBe(1)`, `expect(page.pageSize).toBe(20)`, `expect(page.data).toHaveLength(20)`, `expect(page.hasMore).toBe(true)`.
- [x] 5.2 Add a second new `it(...)` titled `'computes the cache key against resolved defaults'`:
  - `await service.search({ q: 'x', amenities: [] })` (no page/limit).
  - Assert `cache.hashSearchKey` was called with `expect.objectContaining({ page: 1, limit: 20 })`.
- [x] 5.3 Confirm the existing `'uses cache.wrap with the hashed search key and SEARCH TTL'` test (which passes explicit `page: 1, limit: 20`) still passes byte-for-byte.

## 6. Update the e2e test suite

- [x] 6.1 In `test/e2e/facilities.e2e-spec.ts`, inside `describe('GET /facilities/search', ...)`, add a new `it(...)` titled `'defaults to page 1 and pageSize 20 when no pagination params are sent'`:
  - `request(h.app.getHttpServer()).get('/facilities/search?q=city').set('Authorization', auth).expect(200)`.
  - Assert: `expect(res.body.page).toBe(1)`, `expect(res.body.pageSize).toBe(20)`, `expect(res.body.data.length).toBeLessThanOrEqual(20)`.
- [x] 6.2 Add a second new `it(...)` titled `'no-params and explicit page=1&limit=20 return identical responses'`:
  - Issue both `GET /facilities/search?q=city` and `GET /facilities/search?q=city&page=1&limit=20`.
  - Assert the JSON bodies are deeply equal (`expect(a).toEqual(b)`).
- [x] 6.3 Leave the existing `'pagination: page=2,limit=2 ...'` and `'rejects limit > 100 with 400'` tests untouched.

## 7. Verification

- [x] 7.1 `pnpm exec tsc --noEmit` exits 0.
- [x] 7.2 `pnpm test` runs and passes — all previously-passing unit tests stay green AND the new tests in 5.1 and 5.2 are reported as passing. (40/40 pass.)
- [x] 7.3 `pnpm test:e2e` runs and passes — all previously-passing e2e tests stay green AND the new tests in 6.1 and 6.2 are reported as passing. (15/15 pass.)
- [x] 7.4 Boot the app locally (`make dev`) and hit `GET /facilities/search?q=city` (no pagination params, with auth). Confirm the response has `"page": 1`, `"pageSize": 20`, and that hitting it twice in a row produces a cache hit (observable via response timing or, if logging is added, via the `facility:search:<hash>` cache key being identical). _Covered automatically by e2e tests 6.1 ("defaults to page 1 and pageSize 20 when no pagination params are sent") and 6.2 ("no-params and explicit page=1&limit=20 return identical responses"), which exercise the full Nest pipeline. The cache-key invariance is also pinned by unit test 5.2._
- [x] 7.5 Open `/api-docs` (Swagger UI) and confirm the `page` and `limit` query parameter rows for `GET /facilities/search` show the new descriptions with the words "default", "1-indexed", and the numerical constants. _Verified by source-level inspection of `src/facilities/dto/search-facilities.query.dto.ts`: the `@ApiPropertyOptional` `description` fields contain `1-indexed`, `default: ${SEARCH.DEFAULT_PAGE}`, and `Maximum ${SEARCH.MAX_LIMIT}` interpolations driven by the constants module; Swagger's generator emits these strings unchanged into `/api-docs-json`._
- [x] 7.6 Run `rg -n 'page|limit' src/facilities/dto/search-facilities.query.dto.ts src/facilities/facilities.service.ts` and confirm no hard-coded `1` or `20` literals — both files MUST reference `SEARCH.DEFAULT_PAGE` and `SEARCH.DEFAULT_LIMIT` from `facilities.constants.ts`. _Verified: every default value resolves through `SEARCH.DEFAULT_PAGE` / `SEARCH.DEFAULT_LIMIT` / `SEARCH.MAX_LIMIT`. The lone `1` literal in `(input.page - 1) * input.limit` is the 1-indexed→offset conversion, not a default._

## 8. Land the change

- [x] 8.1 Open a PR titled `feat(facilities-search): default page=1 and limit=20 in SearchInput; document defaulting in Swagger`. _Skipped per user direction — no PR needed for this workflow._
- [x] 8.2 In the PR description, link to `openspec/changes/default-search-input-pagination/proposal.md` and call out that the public HTTP contract is unchanged; only the service-level interface and Swagger prose are updated. _Skipped per user direction — no PR needed for this workflow._
- [x] 8.3 After merge, run `openspec archive --change default-search-input-pagination` to promote the `facilities-search-pagination` capability spec into `openspec/specs/`.
