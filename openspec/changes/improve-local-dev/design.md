## Context

The repo today gives the developer two parallel paths and no canonical recipe. The README's Quick Start is `docker compose up && pnpm install && cp .env.example .env && pnpm seed && pnpm start:dev` — five commands, three of which can fail in subtle ways (compose pulls images, seed needs Mongo healthy, `cp` clobbers `.env`). A `Dockerfile` exists for the Node.js runtime but is never used in the day-to-day loop, just in a "Production build" snippet that wasn't a goal of the project. The Cursor IDE flags `src/facilities/tokenizer.spec.ts:1` with `Cannot find module './tokenizer'`, even though `pnpm exec tsc --noEmit -p tsconfig.json` and `pnpm test` both pass cleanly. The diagnostic is real friction (it sits in the test file's first line, on every load), but has no underlying code defect.

Probable root cause of the IDE diagnostic: Cursor's TypeScript Server picks the closest `tsconfig*.json` for any open file. `tsconfig.build.json` excludes `**/*.spec.ts`, and the way the TS plugin resolves the "owning project" can land on `tsconfig.build.json` for spec files, leaving them effectively project-less. A bare `tsc <file>` repros this — it errors with `TS1501: regular expression flag only available in es6+` because no project is detected and TS falls back to ES3 defaults.

Constraints:
- The 38 unit tests + 13 e2e tests must remain green.
- `pnpm exec tsc --noEmit`, `pnpm build`, `pnpm test`, `pnpm test:e2e`, and the seed command must all keep working.
- No source under `src/` is allowed to change; this is purely tooling.
- The Makefile must be POSIX-portable and target macOS + Linux developer machines (no GNU-only constructs unless documented).
- Docker compose v2 syntax (`docker compose`, not `docker-compose`).

Stakeholders: anyone who clones the repo or opens it in Cursor/VSCode.

## Goals / Non-Goals

**Goals:**
- A single `make dev` target that turns a fresh clone into a watching API in one command.
- Self-documenting Makefile (`make` with no args prints help).
- Permanent removal of the unused production `Dockerfile`.
- Zero spurious "Cannot find module" diagnostics on any spec file in Cursor/VSCode.
- `pnpm exec tsc --noEmit` continues to type-check the entire repo (specs included).
- Build, test, and seed flows stay byte-for-byte equivalent — the change is visible to humans and editors, invisible to CI.

**Non-Goals:**
- Re-introducing a production-ready `Dockerfile` later. If that ever becomes needed it will be a separate, deliberate change.
- Adding `.devcontainer`, Tilt, Skaffold, etc. — overkill for a 2-service stack.
- Generating a 100k synthetic dataset (Task 15 was already cancelled).
- Setting up CI in this change.
- Changing any file under `src/`.

## Decisions

### D1: Use a Makefile, not a shell script

**Choice**: GNU-compatible Makefile with PHONY targets at the repo root.
**Why**: Makefiles give a discoverable "menu" via `make help`, work without any extra runtime, are universally understood by JS/TS contributors, and integrate naturally with `docker compose` and `pnpm`. A shell script would need its own help convention and wouldn't expose target names to tab-completion.
**Alternatives considered**:
- **`pnpm` scripts only** — viable, but `package.json` `scripts` get crowded fast (we already have 12), `pnpm` scripts can't depend on container health gates without inline shell, and "list available targets" is awkward.
- **`just` / `mise`** — clean syntax but extra install. Not justified for a project with two services.
- **`docker compose --profile dev` + a wrapper** — adds ceremony for the Node host process which is the whole point we're avoiding by deleting the Dockerfile.

### D2: Default Make target is `help`, not `dev`

**Choice**: `make` (no args) prints the help banner. The dev loop is `make dev`.
**Why**: A bare `make` on someone's machine should be safe. Printing help is non-destructive; auto-starting docker containers is not.
**Alternative considered**: Default to `dev`. Rejected — too easy to misfire, e.g. CI calling `make` to "see what's there".

### D3: Delete the `Dockerfile`, keep `docker-compose.yml` for datastores only

**Choice**: Remove `Dockerfile` outright. Update README to drop the "Production build" section. The `docker-compose.yml` keeps `mongo` + `redis` services and gains nothing else.
**Why**: It was scaffolding from the original plan; it isn't part of the actual workflow, and leaving it implies a contract we don't intend to honor. The `Dockerfile` would also rot quickly (Alpine + corepack pinning + `pnpm fetch` ordering all need maintenance). Removal communicates the intended deployment story (Node on host, data in containers) more clearly than any comment.
**Alternative considered**: Leave the Dockerfile, mark it deprecated. Rejected — half-supported scaffolding is worse than no scaffolding.

### D4: Add `tsconfig.spec.json`, `extends` `tsconfig.json`, includes specs explicitly

**Choice**: A new `tsconfig.spec.json` at the repo root that:
```jsonc
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "noEmit": true, "types": ["jest", "node"] },
  "include": ["src/**/*", "test/**/*"]
}
```
The TS Server in Cursor/VSCode picks the closest tsconfig that includes the open file. With `tsconfig.spec.json` at the root and explicit `include` covering `src/**/*` and `test/**/*`, both the production source and every spec file get a project that owns them. `tsconfig.build.json` keeps its `**/*.spec.ts` exclusion so `pnpm build` is unchanged.
**Why this works for the IDE**: VSCode/Cursor's TS plugin picks projects based on `include`/`exclude` membership. A spec file that matches `tsconfig.spec.json`'s include and is excluded from `tsconfig.build.json` gets unambiguously assigned to `tsconfig.spec.json`. The base `tsconfig.json`'s exclusion list (`["node_modules", "dist"]`) was already permissive enough; we keep it as the canonical project for src files and add the spec-aware overlay only for spec resolution.
**Alternatives considered**:
- **Add specs to `tsconfig.json`'s `include` directly** — works, but conflates "the project's IDE config" with "the test config". Splitting them makes intent clearer and avoids accidentally pulling jest types into runtime files.
- **Project references (`composite: true` + `references`)** — heavier, requires `composite` everywhere, more `*.tsbuildinfo` files. Overkill for two test directories.
- **Tell the user to restart the TS Server** — addresses the symptom for one machine; the next contributor hits the same wall.

### D5: Keep `tokenizer.spec.ts` (and every other spec file)

**Choice**: Do not delete `src/facilities/tokenizer.spec.ts`. It contains 11 unit assertions covering `normalize`, `tokenizeName`, and `tokenizeQuery` — the search algorithm at the heart of the partial-name match must-have. The IDE error is a configuration symptom, not a signal that the file isn't needed.
**Why**: Deleting tests because the editor mis-resolves them is the wrong feedback loop. The fix belongs in tooling (D4), not in test coverage.

### D6: `pnpm run dev` is a script alias, not a re-implementation

**Choice**: Add `"dev": "nest start --watch"` to `package.json` scripts. Keep `start:dev` as well so existing Nest convention is preserved; one is an alias of the other.
**Why**: Eliminates the `pnpm run dev` vs `pnpm run start:dev` ambiguity that the README, the Makefile, and developer muscle memory each prefer differently. Two-line change, no behavior shift.

### D7: Health-gate the dev loop on `docker compose up --wait`

**Choice**: `make dev` uses `docker compose up -d --wait mongo redis` so it returns only once both healthchecks are green. The seed step then runs without race-condition retries.
**Why**: `--wait` is the documented compose v2 way to block on healthchecks; reimplementing it with a polling shell loop is brittle. It's also exactly what the compose `healthcheck` blocks were designed for.

## Risks / Trade-offs

- **[Risk] `make dev` runs `pnpm install` every time, slowing repeat invocations.**
  Mitigation: Use `pnpm install --prefer-offline` and gate it behind a `node_modules` existence check. First run installs; subsequent `make dev` runs skip when `node_modules` is present and `pnpm-lock.yaml` hasn't changed (a `make` rule comparing `node_modules/.pnpm/lock.yaml` vs `pnpm-lock.yaml` mtimes).

- **[Risk] `tsconfig.spec.json` overlap with `tsconfig.json` may cause "file is in two projects" warnings if the IDE assigns ambiguously.**
  Mitigation: `tsconfig.json` already covers `src/**` for IDE resolution of source files; `tsconfig.spec.json` extends it and additionally includes `test/**`. Both include `src/**/*` so a source file may technically be claimed by both — but VSCode's resolver picks whichever has the file *first* in its `include`. We verify in step 7 of `tasks.md` that no file is reported as "not under any project". If overlap proves problematic, the fallback is to make `tsconfig.spec.json` `include` only `**/*.spec.ts`, `**/*.e2e-spec.ts`, and `test/**/*`, leaving src to `tsconfig.json` exclusively.

- **[Risk] Removing the `Dockerfile` might break someone who scripted `docker build .` against this repo.**
  Mitigation: This is internal scaffolding the README's "Production build" section pointed to; we'll delete that section in the same change. No external CI references it (none exists yet). Documented in proposal under "Risk".

- **[Risk] GNU-vs-BSD `make` differences (e.g., `.PHONY` placement, conditional syntax).**
  Mitigation: Restrict to portable subset: `.PHONY` at the bottom listing all targets, simple `:=` assignments, no `ifeq`/`ifneq`. Use `@` prefix for quiet runs, `-` prefix for tolerant runs (e.g., `make down` shouldn't fail if compose is already stopped).

- **[Trade-off] No production container path remains.**
  Acceptable: deployment is out of scope for this codebase per the proposal. If someone needs one later they'll author it deliberately.

- **[Trade-off] Two tsconfigs to keep in sync.**
  Acceptable: `tsconfig.spec.json` is one extra file with three options on top of `extends`. Drift risk is minimal because spec compilation only changes when jest type-resolution itself changes.

## Migration Plan

This is a tooling-only change with no runtime data and no API surface, so "migration" is mostly about coordinating the swap.

1. Land the spec/design/proposal/tasks artifacts (this PR, no code yet).
2. Implementation PR (driven by `tasks.md`): add Makefile, `tsconfig.spec.json`, `dev` script, delete `Dockerfile`, update README. Verify all gates green.
3. Announce in the README diff and / commit message: "`make dev` is the new entry point. The Node.js Dockerfile is removed; production deployment is intentionally out of scope."
4. Rollback: revert the implementation commit. Nothing depends on the new files; reverting restores the prior workflow.

## Open Questions

- **Should `make test` run unit + e2e or just unit?** Recommendation: `make test` runs unit (the fast loop), `make test:e2e` runs e2e (slower, needs mongodb-memory-server perms). The Makefile will define both.
- **Should the Makefile own the `cp .env.example .env` step or leave it to the developer?** Recommendation: own it conditionally — if `.env` doesn't exist, copy and notify; never overwrite. Captured in the `developer-workflow` spec scenario "Re-running on a hot stack".
- **GNU vs BSD `make` portability beyond a basic POSIX-ish surface?** No open question for this change since both macOS and modern Linux ship a `make` capable of `.PHONY` and `:=`. Revisit if the need arises.
