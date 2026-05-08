## 1. Remove the unused production Dockerfile

- [ ] 1.1 Delete `Dockerfile` at the repo root.
- [ ] 1.2 In `README.md`, delete the "Production build" section and any other reference to `docker build` / `docker run` of a service image.
- [ ] 1.3 Verify `docker-compose.yml` only declares `mongo` and `redis` services and their volumes (no Node service has crept in).

## 2. Make the IDE happy on spec files (`tsconfig.spec.json`)

- [ ] 2.1 Create `tsconfig.spec.json` at the repo root extending `./tsconfig.json` with `compilerOptions: { "noEmit": true, "types": ["jest", "node"] }` and `include: ["src/**/*", "test/**/*"]`.
- [ ] 2.2 Confirm `tsconfig.build.json` still has `**/*.spec.ts` (and `test`) in its `exclude` array — no change required, just verify.
- [ ] 2.3 Run `pnpm exec tsc --noEmit -p tsconfig.spec.json` and confirm exit code 0.
- [ ] 2.4 Reload the Cursor/VSCode TypeScript server (`Cmd+Shift+P → TypeScript: Restart TS Server`) and verify `src/facilities/tokenizer.spec.ts:1` no longer shows "Cannot find module './tokenizer'".
- [ ] 2.5 Add a one-line comment at the top of `tsconfig.spec.json` (or note in README under a "Editor tooling" section) explaining its purpose so future contributors don't delete it.

## 3. Add the `dev` pnpm script alias

- [ ] 3.1 In `package.json` `scripts`, add `"dev": "nest start --watch"` immediately after `start:dev` (keep `start:dev` for Nest convention).
- [ ] 3.2 Verify `pnpm run dev` starts the API in watch mode (kill it after the boot log appears).

## 4. Add the Makefile

- [ ] 4.1 Create `Makefile` at the repo root with `.PHONY` declared at the bottom for every public target: `help dev up down seed test test-e2e lint clean install env`.
- [ ] 4.2 Implement `help` (default) — prints a column-aligned list of targets and their one-line descriptions; do NOT execute anything else.
- [ ] 4.3 Implement `env` — internal helper that copies `.env.example` to `.env` only if `.env` does not exist, and prints "created .env" when it does the copy.
- [ ] 4.4 Implement `install` — internal helper that runs `pnpm install --prefer-offline` only when `node_modules` is missing OR `pnpm-lock.yaml` is newer than the install marker file.
- [ ] 4.5 Implement `up` — `docker compose up -d --wait mongo redis`. Document that `--wait` blocks on healthchecks.
- [ ] 4.6 Implement `down` — `docker compose down` (volumes preserved).
- [ ] 4.7 Implement `seed` — depends on `up`, runs `pnpm seed`.
- [ ] 4.8 Implement `dev` — depends on `env`, `install`, `up`, `seed`; finally execs `pnpm run dev`.
- [ ] 4.9 Implement `test` — runs `pnpm test` (unit only).
- [ ] 4.10 Implement `test-e2e` — runs `pnpm test:e2e` (note: requires elevated perms for `mongodb-memory-server`).
- [ ] 4.11 Implement `lint` — runs `pnpm lint`.
- [ ] 4.12 Implement `clean` — removes `dist/`, `coverage/`, `tmp/`, and every `*.tsbuildinfo` at the repo root. MUST NOT touch `node_modules`, `.env`, or docker volumes.
- [ ] 4.13 Sanity-check Makefile portability: only `:=` assignments, only PHONY-declared targets, no `ifeq`/`ifneq`, no GNU-only functions.

## 5. Update the README

- [ ] 5.1 Replace the multi-step "Quick start" section with a single block: `make dev` plus a short note about prerequisites (Docker + Node 22 + pnpm 9).
- [ ] 5.2 Add a short "Available make targets" subsection listing the same targets exposed by `make help`.
- [ ] 5.3 Add a short "Editor tooling" note explaining `tsconfig.spec.json`'s purpose (so it isn't mistaken for cruft).
- [ ] 5.4 Confirm both diagram PNGs (`docs/images/architecture.png`, `docs/images/domain-uml.png`) still render and are still referenced.

## 6. Verification

- [ ] 6.1 From a clean shell (no running containers): run `docker compose down -v` to nuke any lingering volumes, then `make dev` and confirm the API logs `Nest application successfully started` against `http://localhost:<PORT>`.
- [ ] 6.2 Hit `GET /health` and confirm 200 with `mongodb`, `redis`, `memory_heap` indicators all `up`.
- [ ] 6.3 Stop the dev process. Run `make down`, then `make dev` again, and confirm the second boot succeeds without overwriting `.env` and without duplicating seed documents (`db.facilities.countDocuments()` MUST still equal 100).
- [ ] 6.4 Run `pnpm exec tsc --noEmit` (uses default `tsconfig.json`) and `pnpm exec tsc --noEmit -p tsconfig.spec.json`. Both MUST exit 0.
- [ ] 6.5 Run `pnpm test` — confirm 38/38 unit tests pass and `tokenizer.spec.ts` is in the run.
- [ ] 6.6 Run `pnpm test:e2e` — confirm 13/13 e2e tests pass and Jest exits cleanly.
- [ ] 6.7 Run `pnpm build` — confirm `dist/main.js` is emitted, no `*.spec.js` appears in `dist/`, and no `*.tsbuildinfo` is left behind at the repo root.
- [ ] 6.8 Run `make clean` and confirm only `dist/`, `coverage/`, `tmp/`, and any `*.tsbuildinfo` are gone; `node_modules`, `.env`, `assets/`, `docs/`, and the running mongo volume are untouched.
- [ ] 6.9 Open `src/facilities/tokenizer.spec.ts` in Cursor with a fresh window. Confirm zero red squiggles, working go-to-definition on `tokenizeName` jumps to `src/facilities/tokenizer.ts`.
- [ ] 6.10 Run `find . -name 'Dockerfile' -not -path './node_modules/*'` and confirm no output.

## 7. Land the change

- [ ] 7.1 Open a single PR titled "improve local dev: makefile, drop runtime dockerfile, fix spec tsconfig" with the proposal/design/specs/tasks artifacts under `openspec/changes/improve-local-dev/` plus the source-tree changes from sections 1–5.
- [ ] 7.2 In the PR description, link to `openspec/changes/improve-local-dev/proposal.md` and call out the BREAKING removal of `Dockerfile`.
- [ ] 7.3 After merge, run `openspec archive --change improve-local-dev` (or the equivalent the team uses) so `developer-workflow` and `editor-tooling` capabilities promote into `openspec/specs/`.
