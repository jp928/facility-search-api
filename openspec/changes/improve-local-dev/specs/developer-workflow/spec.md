## ADDED Requirements

### Requirement: One-command development startup

A developer SHALL be able to bring the full local stack (MongoDB, Redis, dependencies, seed data, API in watch mode) up from a fresh clone with a single command: `make dev`. The command MUST be idempotent: re-running it on an already-running stack MUST NOT corrupt state, MUST NOT duplicate seed data, and MUST exit non-zero only if a real failure occurs.

#### Scenario: Fresh clone bootstrap
- **WHEN** a developer runs `make dev` against a fresh clone with no `.env`, no installed dependencies, and no running containers
- **THEN** the command MUST install pnpm dependencies, copy `.env.example` to `.env` if `.env` is missing, start MongoDB and Redis via `docker compose`, wait until both containers report `healthy`, run the seed command, and finally start the NestJS API in watch mode listening on the port from `.env`

#### Scenario: Re-running on a hot stack
- **WHEN** a developer runs `make dev` while datastores are already up and the API is not running
- **THEN** the command MUST detect the running containers, MUST NOT recreate them, MUST NOT overwrite an existing `.env`, MUST run the idempotent seed (no duplicate documents), and MUST start the API in watch mode

#### Scenario: Stop the stack
- **WHEN** a developer runs `make down`
- **THEN** the command MUST stop the MongoDB and Redis containers without deleting their volumes, leaving the seeded data intact for the next `make dev`

### Requirement: Discoverable Makefile target list

The `Makefile` MUST list every public target (the ones developers are expected to invoke) along with a one-line description, accessible via `make help` (default target when no argument is given). Internal targets (composition helpers prefixed with `_`) MAY be omitted.

#### Scenario: Default help target
- **WHEN** a developer runs `make` with no arguments
- **THEN** the output MUST list at minimum: `dev`, `up`, `down`, `seed`, `test`, `test:e2e`, `lint`, `clean`, each with a brief description, and MUST NOT execute any of those targets as a side effect

### Requirement: Node runs on host, only datastores in Docker

The repository MUST NOT contain a Node.js runtime `Dockerfile`. The NestJS process is intended to run on the developer's host (`pnpm start:dev` / `pnpm start:prod`), and only the stateful dependencies (MongoDB, Redis) live in containers. The README MUST document this contract.

#### Scenario: Repository does not ship a runtime image
- **WHEN** a developer or CI inspects the repository
- **THEN** there MUST be no `Dockerfile` at the repository root, and the README MUST NOT instruct readers to `docker build` a service image; the `docker-compose.yml` MUST contain only datastore services

### Requirement: `pnpm run dev` script alias

The `package.json` `scripts` block MUST expose `dev` as an alias for the watch-mode start command, so that `pnpm run dev`, `pnpm dev`, and the Makefile's `dev` target all invoke the same underlying behavior.

#### Scenario: Direct script invocation
- **WHEN** a developer runs `pnpm run dev` (or `pnpm dev`) outside the Makefile
- **THEN** the script MUST start the NestJS API in watch mode equivalent to `nest start --watch`

### Requirement: Clean target removes build & test caches

The Makefile MUST provide a `clean` target that removes generated artifacts that would otherwise mask configuration changes: `dist/`, `coverage/`, `tmp/`, every `*.tsbuildinfo` at the repo root, and Jest's transform cache. It MUST NOT remove `node_modules`, `.env`, `assets/`, or any docker volumes.

#### Scenario: Clean does not nuke developer state
- **WHEN** a developer runs `make clean` after a build
- **THEN** `dist/`, `coverage/`, `tmp/`, and any `*.tsbuildinfo` files MUST be deleted; `.env`, `node_modules/`, the seeded MongoDB volume, and `assets/` MUST remain intact

### Requirement: Seed target wraps the seed command

The Makefile MUST expose a `seed` target that runs `pnpm seed` against the running MongoDB container. The target MUST first verify the MongoDB container is healthy and start it if not.

#### Scenario: Seed against running stack
- **WHEN** a developer runs `make seed` while MongoDB is healthy
- **THEN** the target MUST invoke `pnpm seed` and exit zero on success, leaving exactly 100 facility documents in the `facility-search` database
