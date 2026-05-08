## ADDED Requirements

### Requirement: Spec files resolve in the IDE TypeScript Server

Every `*.spec.ts` and `*.e2e-spec.ts` file in the repository MUST be part of a TypeScript project the IDE's language service can find, so that imports inside test files resolve without "Cannot find module" diagnostics. This MUST hold true even though `tsconfig.build.json` deliberately excludes spec files from the production build.

#### Scenario: Importing a sibling source module from a spec
- **WHEN** a developer opens `src/facilities/tokenizer.spec.ts` in Cursor / VSCode and views the import statement `import { tokenizeName, tokenizeQuery, normalize } from './tokenizer';`
- **THEN** the TypeScript language service MUST resolve `./tokenizer` to `src/facilities/tokenizer.ts`, MUST NOT report `Cannot find module './tokenizer' or its corresponding type declarations`, and MUST provide go-to-definition, hover types, and rename refactoring across the spec/source boundary

#### Scenario: Adding a new test alongside an existing source file
- **WHEN** a developer adds a new `*.spec.ts` file next to a source file under `src/`
- **THEN** the IDE MUST resolve relative imports from the new spec without requiring the developer to edit `tsconfig.json`, restart the TS Server, or change build configuration

### Requirement: Spec configuration does not leak into the production build

Adding test-aware TypeScript configuration MUST NOT cause spec files to be emitted into `dist/`, MUST NOT add spec types to the runtime bundle, and MUST NOT slow down `pnpm build`.

#### Scenario: Production build still ships only runtime code
- **WHEN** a developer runs `pnpm build`
- **THEN** `dist/` MUST contain only the files derived from the source set declared by `tsconfig.build.json` (no `*.spec.js`, no `test/` artifacts), and the build MUST complete in time comparable to the pre-change baseline

### Requirement: `tokenizer.spec.ts` is preserved as the algorithmic test of record

The file `src/facilities/tokenizer.spec.ts` MUST remain in the repository. It carries the unit tests for the edge-n-gram tokenizer (`normalize`, `tokenizeName`, `tokenizeQuery`) — the search algorithm at the core of the partial-name match requirement. It MUST continue to pass under `pnpm test`.

#### Scenario: Test suite still includes tokenizer assertions
- **WHEN** `pnpm test` is run
- **THEN** the run MUST include `src/facilities/tokenizer.spec.ts`, all its assertions MUST pass, and the total unit-test count MUST NOT decrease compared to the pre-change baseline (38 tests across 6 suites)

### Requirement: Single canonical command verifies type-checking across all files

A single command (`pnpm exec tsc --noEmit`) MUST type-check every `.ts` file in the repository — `src/`, `test/`, every `*.spec.ts` — using the same resolution rules the IDE uses, so that an IDE-only diagnostic cannot mask a real type error and vice versa.

#### Scenario: One-shot whole-repo type-check
- **WHEN** a developer or CI runs `pnpm exec tsc --noEmit` from the repository root
- **THEN** the command MUST exit zero, MUST cover every `.ts` file under `src/`, `test/`, and any other tracked TypeScript directory, and MUST NOT skip spec files
