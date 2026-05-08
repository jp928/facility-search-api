## Why

Right now, getting a usable dev loop on the project requires reading multiple sections of the README and stitching together five commands (`docker compose up`, `pnpm install`, `cp .env.example .env`, `pnpm seed`, `pnpm start:dev`). The repo also ships a Node.js production `Dockerfile` we don't actually use locally — it pulls a 350+ MB Alpine + Node 22 image on every build and adds confusion about whether developers should run the API in a container or on the host. On top of that, the IDE consistently shows a spurious "Cannot find module './tokenizer'" diagnostic on `src/facilities/tokenizer.spec.ts`, even though `tsc -p tsconfig.json` and `pnpm test` both resolve the file fine — this happens because Cursor's TypeScript Server picks up `tsconfig.build.json` (which excludes `**/*.spec.ts`) for the spec file, leaving it "outside" any project the language service knows about. Together these papercuts add real onboarding friction and constant noise in a critical test file.

## What Changes

- **BREAKING (build artifact):** Delete `Dockerfile`. The Node.js process is intended to run on the host (`pnpm start:dev` / `pnpm start:prod`); only datastores live in containers. Production packaging is out of scope for this codebase.
- Add `Makefile` with one-command targets that wrap docker-compose + pnpm so a fresh clone gets a running stack with `make dev`.
- Add a `dev` script alias in `package.json` (`pnpm run dev` → `nest start --watch`) so the README command, the Makefile, and developer muscle memory all agree.
- Fix the IDE diagnostic on `tokenizer.spec.ts` (and every other `*.spec.ts`) by adding a dedicated `tsconfig.spec.json` that explicitly includes the spec files, and reference it from the workspace so the TS Server resolves spec imports against a project that actually contains them. **Keep `tokenizer.spec.ts`** — it carries 11 unit assertions for the search algorithm and is one of the 6 unit-test suites currently passing.
- Update `README.md` to lead with `make dev` for the quick-start, dropping the multi-step incantation.
- Update `.gitignore` and `Makefile` `clean` target so build/test caches (`*.tsbuildinfo`, `dist`, `coverage`) are easy to wipe in one place.

## Capabilities

### New Capabilities

- `developer-workflow`: One-command local development: bring up datastores, install dependencies, seed, and start the API in watch mode. Covers `make dev`, `make up`, `make down`, `make seed`, `make test`, `make clean`, the `pnpm run dev` script alias, and the explicit "Node runs on host, only data lives in Docker" contract that replaces the deleted `Dockerfile`.
- `editor-tooling`: TypeScript project configuration that makes the IDE's language service unambiguously resolve every source and spec file, eliminating spurious "Cannot find module" errors on test files without adding cost to `pnpm build` or `pnpm test`.

### Modified Capabilities

<!-- None — no existing specs in openspec/specs/ to modify. -->

## Impact

- **Files removed:** `Dockerfile`.
- **Files added:** `Makefile`, `tsconfig.spec.json`.
- **Files modified:** `package.json` (add `dev` script), `README.md` (Quick Start, drop the production-build section that referenced the removed Dockerfile), `.gitignore` (already has `*.tsbuildinfo`, no change needed but verify).
- **Tests:** `pnpm test`, `pnpm test:e2e`, and `pnpm exec tsc --noEmit` must remain green. No source code under `src/` changes.
- **CI:** No CI is currently defined; nothing breaks. Whatever CI is added later should call the `Makefile` targets so local and CI behaviour stay aligned.
- **Onboarding:** New contributors go from five copy-pasted commands to one (`make dev`). The "is this a host process or a container?" question disappears.
- **Risk:** Removing the `Dockerfile` is a one-way door for anyone who was about to build a production image from this repo today — the README's "Production build" section is being deleted for the same reason. If a production container becomes a real requirement later, it should be re-introduced as a separate, deliberate change rather than left as scaffolding.
