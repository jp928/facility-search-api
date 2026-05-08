## Context

The `FacilitiesService.search` entry point takes a `SearchInput` whose `page` and `limit` are declared as required `number`s, but the only production caller — `FacilitiesController.search` — receives those values from `SearchFacilitiesQueryDto`, which already applies the canonical defaults (`SEARCH.DEFAULT_PAGE = 1`, `SEARCH.DEFAULT_LIMIT = 20`) via `class-validator` / `class-transformer`. That means today the runtime *happens* to behave correctly, but only because every caller goes through the DTO. Any new caller (a future scheduled job, a CLI seed/maintenance script, or a unit test that constructs `SearchInput` literally) silently relies on the same coincidence; if they forget either field the offset math becomes `(undefined - 1) * undefined = NaN` and the cache key collapses to `…|undefined|undefined`.

Constraints:
- The HTTP API surface must NOT change. `GET /facilities/search` continues to use 1-indexed pagination, `page >= 1`, `1 <= limit <= 100`, with the same defaults.
- All existing tests (38 unit + 13 e2e) must remain green.
- Cache keys produced for "no params" and explicit `page=1&limit=20` MUST be identical so the existing cache layer doesn't fragment.
- Swagger output must be at least as informative as today; the documented defaults stay numerically the same.
- Follow the project's TypeScript conventions (`.cursor/rules/typescript.mdc`): explicit return types on public functions, prefer narrow types, avoid `any`.

Stakeholders: HTTP clients (no observable change), future internal callers of `FacilitiesService.search`, and reviewers of generated OpenAPI docs.

## Goals / Non-Goals

**Goals:**
- `SearchInput` is honest about which fields the service actually requires: `q` and `amenities` (both already optional/empty-friendly), with `page` and `limit` optional and resolved at the service boundary to `SEARCH.DEFAULT_PAGE` / `SEARCH.DEFAULT_LIMIT`.
- A single canonical resolution point — defaults applied before pagination math AND before cache-key hashing — so behaviour is identical whether the caller is the HTTP controller or anything else.
- Swagger docs explicitly state the defaulting behaviour for `page` and `limit` so API consumers don't have to read source.
- Test coverage proves both layers default correctly: a unit test that calls `service.search` with `page`/`limit` omitted, and an e2e test that hits `/facilities/search` with no query string.

**Non-Goals:**
- Switching to 0-indexed pagination (`page=0` semantics). The existing 1-indexed contract is preserved per the user's clarification.
- Changing the value of `SEARCH.DEFAULT_PAGE`, `SEARCH.DEFAULT_LIMIT`, or `SEARCH.MAX_LIMIT`.
- Widening `CacheService.SearchKeyInput` to accept `undefined` page/limit. Defaults are resolved before the cache call, so the cache layer keeps its strict signature.
- Adding cursor-based pagination, page-size negotiation, or `total_pages` fields.
- Touching the detail endpoint (`GET /facilities/:id`), the repository, or the tokenizer.

## Decisions

### D1: Make `page` and `limit` optional on `SearchInput`, default at the top of `searchUncached`

**Choice**: Change the interface to:
```ts
export interface SearchInput {
  q: string | undefined;
  amenities: string[];
  page?: number;
  limit?: number;
}
```
Then, as the very first lines of `FacilitiesService.search` (before `hashSearchKey`) and again in `searchUncached`, resolve the values:
```ts
const page = input.page ?? SEARCH.DEFAULT_PAGE;
const limit = input.limit ?? SEARCH.DEFAULT_LIMIT;
```
Pass the resolved `{ ...input, page, limit }` (a single concrete object) to both `cache.hashSearchKey` and the rest of `searchUncached`, so every downstream consumer sees the same canonical values.

**Why**: `??` (nullish coalescing) handles both `undefined` and the controller's "user omitted the field, DTO transformed it" path. Resolving once at the entry point is the simplest invariant — no helper function, no class-validator import in the service, no leakage of `undefined` into pagination math or cache keys.

**Alternatives considered**:
- **Use TypeScript default parameters in a destructure** (`const { page = 1, limit = 20 } = input`). Rejected: hard-codes the magic numbers in two places; we'd lose the link to `SEARCH.DEFAULT_*` constants and risk drift.
- **Add a private `applyDefaults(input)` helper.** Considered, but the resolution is two `??` lines — adding a method costs more attention than it saves.
- **Keep the interface required and rely on the DTO.** Rejected: that's exactly the footgun the proposal calls out; new callers don't go through the DTO.

### D2: Keep 1-indexed pagination; do NOT change `SEARCH.DEFAULT_PAGE`

**Choice**: `SEARCH.DEFAULT_PAGE` stays at `1`. `SearchFacilitiesQueryDto` still validates `@Min(1)`. The phrase "first page" in the proposal maps to `page = 1`.

**Why**: 1-indexed pagination is already woven through the DTO, the OpenAPI annotations, the unit tests (`page: 1, limit: 10`), the e2e tests (`page=2&limit=2`), and the response payload (`page: input.page` is echoed back). Switching to 0-indexed would be a breaking API change for every consumer, plus the cache invalidation work, plus updating every test. The user-facing prose "first page" is satisfied by `1`.

**Alternative considered**: Switch `DEFAULT_PAGE = 0` and update `@Min(0)` and the offset formula to `input.page * input.limit`. Rejected per the user's explicit answer to keep 1-indexed and backward compatibility.

### D3: Resolve defaults BEFORE `cache.hashSearchKey`

**Choice**: `hashSearchKey` continues to require `page: number, limit: number` (its `SearchKeyInput` type is unchanged). The service's `search` method computes the resolved page/limit first, then calls `this.cache.hashSearchKey({ ...input, page, limit })`.

**Why**: The cache layer should never see `undefined` for `page`/`limit`. Today its canonical-string builder does `String(input.page)` which would emit the literal string `"undefined"` if defaults weren't resolved — same input, different cache buckets, broken hit rate. Keeping `SearchKeyInput` strict makes the invariant a compile-time check.

**Alternative considered**: Widen `SearchKeyInput.page` and `.limit` to `number | undefined` and have `hashSearchKey` apply defaults internally. Rejected: hides defaulting in two places, duplicates the constant reference, and makes the cache layer responsible for business defaults that belong to the search contract.

### D4: Update Swagger prose, but not field-level numbers

**Choice**: In `SearchFacilitiesQueryDto`:
- Add a `description` to the `page` and `limit` `@ApiPropertyOptional` decorators that calls out the defaulting behaviour explicitly (e.g. `description: '1-indexed page number. Omit to receive the first page (default: 1).'`).
- Leave `default`, `minimum`, and `maximum` exactly as they are — they already match `SEARCH.DEFAULT_PAGE` / `SEARCH.DEFAULT_LIMIT` / `SEARCH.MAX_LIMIT`.

**Why**: The numerical contract isn't changing; only the documentation is being clarified to match the now-explicit service contract. We avoid drift by keeping the single source of truth in `facilities.constants.ts` and referencing it from both the DTO defaults and the description text construction.

### D5: Test in two layers

**Choice**:
- **Unit (`facilities.service.spec.ts`)**: Add a single new test — `'applies SEARCH defaults when page and limit are omitted'` — that calls `service.search({ q: 'a', amenities: [] })` (no page/limit) and asserts `page === 1`, `pageSize === 20`, and that `cache.hashSearchKey` is invoked with the resolved `{ page: 1, limit: 20 }` object.
- **E2E (`facilities.e2e-spec.ts`)**: Add a new test — `'defaults to page 1 and pageSize 20 when no pagination params are sent'` — that hits `/facilities/search?q=city` (no page/limit) and asserts `body.page === 1`, `body.pageSize === 20`, and that the slice length equals `min(total, 20)`.

**Why**: The unit test pins the service-level invariant (defaults applied before the cache key + before pagination math). The e2e test pins the public observable behaviour through the full Nest validation + transformation pipeline. Together they cover both layers without duplicating concerns.

**Alternative considered**: Only an e2e test. Rejected: the explicit purpose of the change is the *service-level* contract; not unit-testing it leaves the regression that motivated this change unguarded for non-HTTP callers.

### D6: Audit callers, no expected non-HTTP callers today

**Choice**: As part of the implementation, run `grep -nE 'service\.search\(|FacilitiesService.*search|\bSearchInput\b' src test` and confirm only `facilities.controller.ts`, `facilities.service.spec.ts`, and `facilities.service.ts` itself reference the API. If any seed/CLI/job script appears, update it to either omit pagination (taking advantage of defaults) or pass explicit values — whichever matches the call site's intent.

**Why**: The proposal's "Investigate other callers" branch demands evidence, not assumption. The audit is fast (one ripgrep) and either confirms safety or surfaces a small fix to fold into the same change.

## Risks / Trade-offs

- **[Risk] A future contributor adds a non-HTTP caller that passes `page: 0` literally, expecting "default" semantics.**
  Mitigation: `0 ?? 1` evaluates to `0`, which then fails `@Min(1)` only at the DTO layer, NOT at the service layer. To keep the service contract honest, the resolved `page` must still be sane. Add a brief inline comment documenting that `?? DEFAULT_PAGE` only triggers on `null`/`undefined`. If a stronger guard is desired later, the service can additionally clamp `page < 1` to the default — but that's a behaviour change beyond this proposal's scope, so we leave it untouched.

- **[Risk] Cache key drift between callers who rely on defaults vs. callers who pass explicit values.**
  Mitigation: D3 — defaults are resolved BEFORE `hashSearchKey`, so `service.search({ q: 'x', amenities: [] })` and `service.search({ q: 'x', amenities: [], page: 1, limit: 20 })` produce the same cache key. The unit test added in D5 pins this.

- **[Risk] Swagger description prose drifts from the constant values.**
  Mitigation: Build the description string from `SEARCH.DEFAULT_PAGE` / `SEARCH.DEFAULT_LIMIT` (`description: \`1-indexed page number. Defaults to ${SEARCH.DEFAULT_PAGE}.\``) so the constant remains the single source of truth.

- **[Trade-off] Two interfaces (`SearchInput`, `SearchKeyInput`) now differ in optionality of `page`/`limit`.**
  Acceptable: their roles are different. `SearchInput` is the *intent* of a caller (page/limit may be unspecified). `SearchKeyInput` is the *resolved* shape used by the cache (every field is concrete). Keeping them distinct documents the invariant.

## Migration Plan

1. Land this proposal/design/specs/tasks set as a single PR (no source change yet).
2. Implementation PR (driven by `tasks.md`):
   - Update `SearchInput` interface and `FacilitiesService.search` / `searchUncached` defaulting.
   - Update `SearchFacilitiesQueryDto` description prose.
   - Update `FacilitiesController.search` only if the `query.page`/`query.limit` access expression needs to change (it should not — the DTO still emits resolved numbers).
   - Add unit test + e2e test cases.
   - Run `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:e2e` — all green.
3. Rollback: revert the implementation commit. The proposal/design/specs/tasks artifacts can stay in `openspec/changes/` (no runtime effect) or be removed in the same revert.
4. Archive: after merge, run `openspec archive --change default-search-input-pagination` so the `facilities-search-pagination` capability promotes to `openspec/specs/`.

## Open Questions

- **Should we additionally clamp out-of-range explicit values at the service layer (e.g. `page < 1` ⇒ default)?** Recommendation: NO for this change — keep the service contract as "respect what the caller passes; default only when omitted", and rely on the DTO for boundary validation at the HTTP edge. If a non-HTTP caller wants clamping, it can opt in. Revisit if a real caller appears.
- **Do we want to expose the resolved `page` / `limit` separately from the input echo on the response?** Today the response already echoes `page: input.page` and `pageSize: input.limit` — after this change those will reflect *resolved* values when the caller omitted them, which is exactly what we want, so no schema change is needed.
