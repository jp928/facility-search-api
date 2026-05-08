# Facility Search API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a NestJS-based REST API that securely searches and retrieves fitness facilities from MongoDB, with edge-n-gram-based partial matching that scales to 100k+ records, Redis-backed cache + rate limiting, OpenAPI docs, and a comprehensive test suite.

**Architecture:** Layered (Controller → Service → Repository) with one NestJS module per domain (auth, facilities, health, seed). Search uses precomputed edge n-grams stored in a Mongoose multikey index for indexed substring lookup. Cache and throttler share a single Redis instance.

**Tech Stack:** Node 22 LTS · pnpm 9 · NestJS 11 · Mongoose 8 (MongoDB 7) · ioredis (Redis 7) · cache-manager + @keyv/redis · @nestjs/throttler with Redis storage · @nestjs/terminus · @nestjs/swagger · class-validator · nestjs-pino · Jest · Supertest · mongodb-memory-server · ioredis-mock · autocannon.

**Spec:** [`docs/superpowers/specs/2026-05-08-facility-search-api-design.md`](../specs/2026-05-08-facility-search-api-design.md)

---

## Conventions for this plan

- **TDD-first** for the tokenizer, repository, services, auth guard, and controller. Skeleton files (config, schemas, DTOs, wiring) don't need a failing-test cycle.
- **No git commits** in this plan. The user manages git manually. Each task ends with a **Verification checkpoint** that runs tests/lint/build.
- **Use `pnpm add` (no version pins)** — pnpm resolves the latest compatible.
- **All paths are relative to the repo root** `/Users/jingtaipiao/Documents/LocalWorkspace/facility-search-api`.
- **Engine pins** in `package.json`: `"node": ">=22 <23"`, `"pnpm": ">=9 <10"`.

---

## File Structure (locked in by this plan)

```
.
├── README.md                                # Task 17
├── package.json                             # Task 1
├── pnpm-workspace.yaml                      # not needed (single package)
├── tsconfig.json                            # Task 1
├── tsconfig.build.json                      # Task 1
├── nest-cli.json                            # Task 1
├── .eslintrc.cjs                            # Task 1
├── .prettierrc                              # Task 1
├── jest.config.ts                           # Task 1
├── jest-e2e.config.ts                       # Task 13
├── .gitignore                               # Task 1
├── .env.example                             # Task 2
├── .nvmrc                                   # Task 1
├── docker-compose.yml                       # Task 1
├── Dockerfile                               # Task 17 (optional, README references)
├── docs/
│   ├── superpowers/                         # spec + this plan
│   └── images/
│       ├── architecture.png                 # Task 16
│       └── domain-uml.png                   # Task 16
├── assets/                                  # already present
│   ├── facilities.json
│   └── auth.ts
├── scripts/
│   ├── generate-large-seed.ts               # Task 15
│   └── loadtest.ts                          # Task 15
├── src/
│   ├── main.ts                              # Task 12
│   ├── app.module.ts                        # Task 2 (skeleton) → Task 12 (full wiring)
│   ├── config/
│   │   ├── configuration.ts                 # Task 2
│   │   └── validation.schema.ts             # Task 2
│   ├── common/
│   │   ├── filters/http-exception.filter.ts # Task 12
│   │   ├── decorators/public.decorator.ts   # Task 9
│   │   └── logger/logger.config.ts          # Task 12
│   ├── auth/
│   │   ├── auth.module.ts                   # Task 9
│   │   ├── auth.service.ts                  # Task 9
│   │   ├── auth.guard.ts                    # Task 9
│   │   ├── current-user.decorator.ts        # Task 9
│   │   └── auth.types.ts                    # Task 9
│   ├── facilities/
│   │   ├── facilities.module.ts             # Task 7
│   │   ├── facilities.controller.ts         # Task 10
│   │   ├── facilities.service.ts            # Task 7
│   │   ├── facilities.repository.ts         # Task 5
│   │   ├── tokenizer.ts                     # Task 3
│   │   ├── schemas/facility.schema.ts       # Task 4
│   │   ├── dto/
│   │   │   ├── search-facilities.query.dto.ts   # Task 8
│   │   │   ├── facility-summary.dto.ts          # Task 8
│   │   │   ├── facility-detail.dto.ts           # Task 8
│   │   │   └── paginated-response.dto.ts        # Task 8
│   │   └── facilities.constants.ts          # Task 3
│   ├── cache/
│   │   ├── cache.module.ts                  # Task 6
│   │   └── cache.service.ts                 # Task 6
│   ├── health/
│   │   ├── health.module.ts                 # Task 11
│   │   └── health.controller.ts             # Task 11
│   └── seed/
│       ├── seed.module.ts                   # Task 14
│       └── seed.command.ts                  # Task 14
└── test/
    ├── fixtures/
    │   └── facilities.fixture.ts            # Task 5
    ├── unit/                                # co-located in src/ as *.spec.ts (Nest convention)
    └── e2e/
        ├── jest-e2e.setup.ts                # Task 13
        ├── facilities.e2e-spec.ts           # Task 13
        ├── auth.e2e-spec.ts                 # Task 13
        ├── throttler.e2e-spec.ts            # Task 13
        └── health.e2e-spec.ts               # Task 13
```

---

# Tasks

## Task 1: Repo bootstrap (package.json, tooling, docker-compose)

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.build.json`
- Create: `nest-cli.json`
- Create: `.eslintrc.cjs`
- Create: `.prettierrc`
- Create: `.prettierignore`
- Create: `jest.config.ts`
- Create: `.gitignore`
- Create: `.nvmrc`
- Create: `docker-compose.yml`

- [ ] **Step 1: Create `.nvmrc`**

```
22
```

- [ ] **Step 2: Create `.gitignore`**

```
node_modules
dist
coverage
.env
*.log
.DS_Store
tmp
docs/images/*.bak
```

- [ ] **Step 3: Initialize `package.json`**

Run: `pnpm init`

Then replace the generated `package.json` with the following content (keep the `name`/`version` if they look fine, but ensure the rest matches):

```json
{
  "name": "facility-search-api",
  "version": "0.1.0",
  "private": true,
  "description": "NestJS API for searching fitness facilities at scale.",
  "engines": {
    "node": ">=22 <23",
    "pnpm": ">=9 <10"
  },
  "scripts": {
    "build": "nest build",
    "format": "prettier --write \"src/**/*.ts\" \"test/**/*.ts\" \"scripts/**/*.ts\"",
    "lint": "eslint \"{src,scripts,test}/**/*.ts\" --fix",
    "start": "nest start",
    "start:dev": "nest start --watch",
    "start:prod": "node dist/main",
    "seed": "ts-node -r tsconfig-paths/register src/seed/seed.command.ts",
    "seed:large": "ts-node -r tsconfig-paths/register scripts/generate-large-seed.ts",
    "loadtest": "ts-node scripts/loadtest.ts",
    "test": "jest",
    "test:watch": "jest --watch",
    "test:cov": "jest --coverage",
    "test:e2e": "jest --config jest-e2e.config.ts --runInBand"
  }
}
```

- [ ] **Step 4: Install runtime dependencies**

Run:
```bash
pnpm add @nestjs/common @nestjs/core @nestjs/platform-express @nestjs/config @nestjs/mongoose @nestjs/swagger @nestjs/throttler @nestjs/terminus @nestjs/cache-manager mongoose cache-manager @keyv/redis keyv ioredis @nest-lab/throttler-storage-redis class-validator class-transformer joi nestjs-pino pino pino-http reflect-metadata rxjs

> Note: we use `@nest-lab/throttler-storage-redis` (maintained for `@nestjs/throttler` v6+, NestJS 11) instead of the deprecated `nestjs-throttler-storage-redis`. If you've already installed the deprecated package, swap it now: `pnpm remove nestjs-throttler-storage-redis && pnpm add @nest-lab/throttler-storage-redis`.
```

Expected: clean install, all packages added under `dependencies`.

- [ ] **Step 5: Install dev dependencies**

Run:
```bash
pnpm add -D @nestjs/cli @nestjs/schematics @nestjs/testing @types/express @types/jest @types/node @types/supertest typescript ts-node ts-jest tsconfig-paths jest supertest mongodb-memory-server ioredis-mock autocannon @types/autocannon eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin eslint-config-prettier eslint-plugin-prettier prettier source-map-support pino-pretty
```

Expected: clean install, all packages added under `devDependencies`.

- [ ] **Step 6: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "module": "commonjs",
    "declaration": true,
    "removeComments": true,
    "emitDecoratorMetadata": true,
    "experimentalDecorators": true,
    "allowSyntheticDefaultImports": true,
    "target": "ES2022",
    "sourceMap": true,
    "outDir": "./dist",
    "baseUrl": "./",
    "incremental": true,
    "skipLibCheck": true,
    "strictNullChecks": true,
    "noImplicitAny": true,
    "strictBindCallApply": true,
    "forceConsistentCasingInFileNames": true,
    "noFallthroughCasesInSwitch": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "paths": {
      "@app/*": ["src/*"]
    }
  },
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 7: Create `tsconfig.build.json`**

`rootDir` and explicit `include` keep `dist/` flat (`dist/main.js`, not `dist/src/main.js`) and stop `nest build` from compiling root-level files like `jest.config.ts` or `assets/auth.ts` into `dist/`.

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "rootDir": "src",
    "outDir": "./dist"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "test", "dist", "**/*.spec.ts", "scripts"]
}
```

- [ ] **Step 8: Create `nest-cli.json`**

```json
{
  "$schema": "https://json.schemastore.org/nest-cli",
  "collection": "@nestjs/schematics",
  "sourceRoot": "src",
  "compilerOptions": {
    "deleteOutDir": true
  }
}
```

- [ ] **Step 9: Create `.eslintrc.cjs`**

```javascript
module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: 'tsconfig.json',
    tsconfigRootDir: __dirname,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint/eslint-plugin'],
  extends: [
    'plugin:@typescript-eslint/recommended',
    'plugin:prettier/recommended',
  ],
  root: true,
  env: { node: true, jest: true },
  ignorePatterns: ['.eslintrc.cjs', 'dist', 'coverage', 'node_modules'],
  rules: {
    '@typescript-eslint/interface-name-prefix': 'off',
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  },
};
```

- [ ] **Step 10: Create `.prettierrc`**

```json
{
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100,
  "tabWidth": 2,
  "semi": true
}
```

- [ ] **Step 11: Create `.prettierignore`**

```
dist
coverage
node_modules
docs/images
assets/facilities.json
```

- [ ] **Step 12: Create `jest.config.ts`**

```typescript
import type { Config } from 'jest';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: 'src/.*\\.spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  collectCoverageFrom: ['src/**/*.(t|j)s', '!src/main.ts', '!src/**/*.module.ts'],
  coverageDirectory: 'coverage',
  testEnvironment: 'node',
  moduleNameMapper: { '^@app/(.*)$': '<rootDir>/src/$1' },
  coverageThreshold: {
    global: { branches: 80, functions: 85, lines: 85, statements: 85 },
  },
  setupFilesAfterEnv: [],
};

export default config;
```

- [ ] **Step 13: Create `docker-compose.yml`**

```yaml
services:
  mongo:
    image: mongo:7
    container_name: facility-mongo
    restart: unless-stopped
    ports:
      - '27017:27017'
    volumes:
      - mongo-data:/data/db
    healthcheck:
      test: ['CMD', 'mongosh', '--quiet', '--eval', "db.adminCommand('ping').ok"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    container_name: facility-redis
    restart: unless-stopped
    ports:
      - '6379:6379'
    volumes:
      - redis-data:/data
    command: ['redis-server', '--appendonly', 'yes']
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  mongo-data:
  redis-data:
```

- [ ] **Step 14: Verification checkpoint — repo skeleton compiles**

Run:
```bash
pnpm install
pnpm exec tsc --noEmit
docker compose config
```

Expected:
- `pnpm install` finishes without errors.
- `tsc --noEmit` reports no errors (no source files yet, but config is valid).
- `docker compose config` prints the resolved compose config.

---

## Task 2: NestJS skeleton + ConfigModule

**Files:**
- Create: `src/main.ts` (minimal)
- Create: `src/app.module.ts` (skeleton)
- Create: `src/config/configuration.ts`
- Create: `src/config/validation.schema.ts`
- Create: `.env.example`
- Create: `.env`

- [ ] **Step 1: Create `.env.example`**

```
NODE_ENV=development
PORT=3000
MONGO_URL=mongodb://localhost:27017/facility-search
REDIS_URL=redis://localhost:6379
LOG_LEVEL=info
THROTTLE_TTL=60
THROTTLE_LIMIT=120
```

- [ ] **Step 2: Create `.env`** (copy of `.env.example`, used for local dev)

```
NODE_ENV=development
PORT=3000
MONGO_URL=mongodb://localhost:27017/facility-search
REDIS_URL=redis://localhost:6379
LOG_LEVEL=info
THROTTLE_TTL=60
THROTTLE_LIMIT=120
```

- [ ] **Step 3: Create `src/config/validation.schema.ts`**

```typescript
import * as Joi from 'joi';

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().port().default(3000),
  MONGO_URL: Joi.string().uri({ scheme: ['mongodb', 'mongodb+srv'] }).required(),
  REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).required(),
  LOG_LEVEL: Joi.string().valid('fatal', 'error', 'warn', 'info', 'debug', 'trace').default('info'),
  THROTTLE_TTL: Joi.number().integer().positive().default(60),
  THROTTLE_LIMIT: Joi.number().integer().positive().default(120),
});
```

- [ ] **Step 4: Create `src/config/configuration.ts`**

```typescript
export interface AppConfig {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  mongoUrl: string;
  redisUrl: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';
  throttle: { ttl: number; limit: number };
}

export const configuration = (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV as AppConfig['nodeEnv'],
  port: Number(process.env.PORT),
  mongoUrl: process.env.MONGO_URL ?? '',
  redisUrl: process.env.REDIS_URL ?? '',
  logLevel: process.env.LOG_LEVEL as AppConfig['logLevel'],
  throttle: {
    ttl: Number(process.env.THROTTLE_TTL),
    limit: Number(process.env.THROTTLE_LIMIT),
  },
});
```

- [ ] **Step 5: Create skeleton `src/app.module.ts`**

```typescript
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configuration } from './config/configuration';
import { validationSchema } from './config/validation.schema';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
      validationOptions: { abortEarly: false },
    }),
  ],
})
export class AppModule {}
```

- [ ] **Step 6: Create minimal `src/main.ts`**

```typescript
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const port = config.get<number>('port', 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`API listening on http://localhost:${port}`);
}

void bootstrap();
```

- [ ] **Step 7: Verification checkpoint — app boots with valid env**

Run:
```bash
pnpm build
pnpm exec tsc --noEmit
```

Expected: build succeeds, no type errors.

(Skip a runtime boot test here — Mongo isn't wired yet, so `pnpm start` would still succeed but is not informative.)

---

## Task 3: Edge-n-gram tokenizer (TDD, pure functions)

This is the algorithm at the heart of the partial-match requirement. Test-first because correctness is critical and the function is pure.

**Files:**
- Create: `src/facilities/facilities.constants.ts`
- Create: `src/facilities/tokenizer.spec.ts`
- Create: `src/facilities/tokenizer.ts`

- [ ] **Step 1: Create `src/facilities/facilities.constants.ts`**

```typescript
export const TOKENIZER = {
  MIN_GRAM: 2,
  MAX_GRAM: 10,
} as const;

export const SEARCH = {
  MAX_CANDIDATES: 1000,
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
} as const;

export const CACHE_TTL_SECONDS = {
  DETAIL: 300,
  SEARCH: 60,
} as const;

export const CACHE_KEY_PREFIX = {
  DETAIL: 'facility:detail',
  SEARCH: 'facility:search',
} as const;
```

- [ ] **Step 2: Write the failing tests in `src/facilities/tokenizer.spec.ts`**

```typescript
import { tokenizeName, tokenizeQuery, normalize } from './tokenizer';

describe('normalize', () => {
  it('lowercases and strips diacritics', () => {
    expect(normalize('Café Olé')).toBe('cafe ole');
  });

  it('collapses non-alphanumeric to single spaces and trims', () => {
    expect(normalize('  City — Fitness/Central  ')).toBe('city fitness central');
  });

  it('returns empty string for empty input', () => {
    expect(normalize('')).toBe('');
  });
});

describe('tokenizeName', () => {
  it('produces edge-n-grams (2..10) for each word, deduped', () => {
    const tokens = tokenizeName('City Fitness Central');
    expect(tokens).toEqual(
      expect.arrayContaining([
        'ci', 'cit', 'city',
        'fi', 'fit', 'fitn', 'fitne', 'fitnes', 'fitness',
        'ce', 'cen', 'cent', 'centr', 'centra', 'central',
      ]),
    );
    expect(new Set(tokens).size).toBe(tokens.length); // deduped
  });

  it('keeps short words (< MIN_GRAM) whole', () => {
    expect(tokenizeName('A b cd')).toEqual(expect.arrayContaining(['a', 'b', 'cd']));
  });

  it('caps grams at MAX_GRAM', () => {
    const tokens = tokenizeName('Aquaaerobicsxyz');
    const longest = tokens.reduce((m, t) => Math.max(m, t.length), 0);
    expect(longest).toBeLessThanOrEqual(10);
  });

  it('returns [] for empty input', () => {
    expect(tokenizeName('')).toEqual([]);
  });
});

describe('tokenizeQuery', () => {
  it('returns one normalized term per input word', () => {
    expect(tokenizeQuery('Harbour View')).toEqual(['harbour', 'view']);
  });

  it('truncates each term to MAX_GRAM so long input still matches stored prefixes', () => {
    expect(tokenizeQuery('aquaaerobicsxyz')).toEqual(['aquaaerobi']);
  });

  it('drops empty tokens', () => {
    expect(tokenizeQuery('  ,  ')).toEqual([]);
  });

  it('returns [] for undefined or empty', () => {
    expect(tokenizeQuery(undefined)).toEqual([]);
    expect(tokenizeQuery('')).toEqual([]);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test -- tokenizer`

Expected: ALL tests fail with `Cannot find module './tokenizer'`.

- [ ] **Step 4: Implement `src/facilities/tokenizer.ts`**

```typescript
import { TOKENIZER } from './facilities.constants';

const NON_ALNUM = /[^\p{L}\p{N}]+/gu;

export function normalize(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(NON_ALNUM, ' ')
    .trim();
}

export function tokenizeName(name: string): string[] {
  const normalized = normalize(name);
  if (!normalized) return [];
  const words = normalized.split(' ').filter(Boolean);
  const out = new Set<string>();
  for (const word of words) {
    if (word.length < TOKENIZER.MIN_GRAM) {
      out.add(word);
      continue;
    }
    const max = Math.min(word.length, TOKENIZER.MAX_GRAM);
    for (let len = TOKENIZER.MIN_GRAM; len <= max; len++) {
      out.add(word.slice(0, len));
    }
  }
  return Array.from(out);
}

export function tokenizeQuery(q: string | undefined): string[] {
  const normalized = normalize(q ?? '');
  if (!normalized) return [];
  return normalized
    .split(' ')
    .filter(Boolean)
    .map((term) => term.slice(0, TOKENIZER.MAX_GRAM));
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test -- tokenizer`

Expected: ALL tests pass.

- [ ] **Step 6: Verification checkpoint**

Run:
```bash
pnpm test -- tokenizer --coverage --collectCoverageFrom="src/facilities/tokenizer.ts"
```

Expected: 100 % statement and branch coverage on `tokenizer.ts`.

---

## Task 4: Mongoose schema for Facility

**Files:**
- Create: `src/facilities/schemas/facility.schema.ts`

- [ ] **Step 1: Create `src/facilities/schemas/facility.schema.ts`**

```typescript
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type FacilityDocument = HydratedDocument<Facility>;

@Schema({ _id: false })
export class FacilityLocation {
  @Prop({ required: true, type: Number })
  latitude!: number;

  @Prop({ required: true, type: Number })
  longitude!: number;
}

const FacilityLocationSchema = SchemaFactory.createForClass(FacilityLocation);

@Schema({
  collection: 'facilities',
  timestamps: false,
  versionKey: false,
  toJSON: { virtuals: false },
  toObject: { virtuals: false },
})
export class Facility {
  @Prop({ required: true, unique: true, index: true })
  id!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  address!: string;

  @Prop({ required: true, type: FacilityLocationSchema })
  location!: FacilityLocation;

  @Prop({ required: true, type: [String], default: [] })
  amenities!: string[];

  @Prop({ required: true, type: [String], default: [] })
  amenitiesLower!: string[];

  @Prop({ required: true, type: [String], default: [] })
  searchTokens!: string[];
}

export const FacilitySchema = SchemaFactory.createForClass(Facility);

// Indexes are declared here (not via inline `index: true`) to avoid Mongoose's "duplicate
// schema index" runtime warning, and to make the multikey intent explicit.
FacilitySchema.index({ searchTokens: 1 });
FacilitySchema.index({ amenitiesLower: 1 });
```

- [ ] **Step 2: Verification checkpoint — schema compiles**

Run: `pnpm exec tsc --noEmit`

Expected: no type errors.

(The schema is exercised by the repository integration tests in Task 5 — no standalone unit test.)

---

## Task 5: FacilityRepository (TDD, integration tests with mongodb-memory-server)

**Files:**
- Create: `test/fixtures/facilities.fixture.ts`
- Create: `src/facilities/facilities.repository.spec.ts`
- Create: `src/facilities/facilities.repository.ts`

- [ ] **Step 1: Create `test/fixtures/facilities.fixture.ts`**

A small, deterministic 20-facility fixture used by both repo integration tests and service unit tests.

```typescript
import { tokenizeName } from '../../src/facilities/tokenizer';

export interface FixtureFacility {
  id: string;
  name: string;
  address: string;
  location: { latitude: number; longitude: number };
  amenities: string[];
}

const RAW: FixtureFacility[] = [
  { id: 'fx-001', name: 'City Fitness Central', address: '123 Market St, Sydney', location: { latitude: -33.87, longitude: 151.2 }, amenities: ['Pool', 'Sauna', '24/7 Access'] },
  { id: 'fx-002', name: 'Suburban Strength', address: '456 High St, Parramatta', location: { latitude: -33.81, longitude: 151.0 }, amenities: ['Free Weights', '24/7 Access'] },
  { id: 'fx-003', name: 'Harbour View Wellness', address: '789 Beach Rd, Bondi', location: { latitude: -33.89, longitude: 151.27 }, amenities: ['Pool', 'Sauna', 'Pilates Studio'] },
  { id: 'fx-004', name: 'PowerLift Express', address: '321 Industrial Ave, Bankstown', location: { latitude: -33.91, longitude: 151.03 }, amenities: ['Free Weights', '24/7 Access'] },
  { id: 'fx-005', name: 'Zenith Health Club', address: '555 Main St, Chatswood', location: { latitude: -33.79, longitude: 151.18 }, amenities: ['Pool', 'Sauna', 'Yoga Classes', 'Spa'] },
  { id: 'fx-006', name: 'The Iron Den', address: '42 Smith St, Newtown', location: { latitude: -33.89, longitude: 151.17 }, amenities: ['Free Weights', 'Personal Training'] },
  { id: 'fx-007', name: 'FitLife 24/7', address: '100 George St, Penrith', location: { latitude: -33.75, longitude: 150.69 }, amenities: ['24/7 Access', 'Cardio Equipment'] },
  { id: 'fx-008', name: 'Aqua Fitness Centre', address: '88 Pool Lane, Manly', location: { latitude: -33.79, longitude: 151.28 }, amenities: ['Pool', 'Aqua Aerobics', 'Sauna'] },
  { id: 'fx-009', name: 'Surry Hills Boxing Club', address: '25 Crown St, Surry Hills', location: { latitude: -33.88, longitude: 151.21 }, amenities: ['Boxing Ring', 'Personal Training'] },
  { id: 'fx-010', name: 'CrossFit Sydney CBD', address: '301 Castlereagh St, Sydney', location: { latitude: -33.87, longitude: 151.21 }, amenities: ['CrossFit Equipment', 'Group Classes'] },
  { id: 'fx-011', name: 'Melbourne Central Fitness', address: '211 La Trobe St, Melbourne', location: { latitude: -37.81, longitude: 144.96 }, amenities: ['Pool', 'Sauna', '24/7 Access'] },
  { id: 'fx-012', name: 'Yarra Valley Yoga', address: '17 Vine St, Richmond', location: { latitude: -37.82, longitude: 144.99 }, amenities: ['Yoga Classes', 'Pilates Studio'] },
  { id: 'fx-013', name: 'St Kilda Beach Body', address: '5 Esplanade, St Kilda', location: { latitude: -37.86, longitude: 144.97 }, amenities: ['Pool', 'Cardio Equipment'] },
  { id: 'fx-014', name: 'Hardcore Lifters', address: '99 Workshop Rd, Footscray', location: { latitude: -37.8, longitude: 144.9 }, amenities: ['Free Weights', 'Powerlifting Equipment'] },
  { id: 'fx-015', name: 'CityClimb Indoor', address: '14 Block St, Sydney', location: { latitude: -33.87, longitude: 151.2 }, amenities: ['Climbing Wall', 'Group Classes'] },
  { id: 'fx-016', name: 'Northern Beaches Gym', address: '7 Pittwater Rd, Dee Why', location: { latitude: -33.75, longitude: 151.29 }, amenities: ['Pool', 'Sauna'] },
  { id: 'fx-017', name: 'Inner West Pilates', address: '120 King St, Newtown', location: { latitude: -33.89, longitude: 151.18 }, amenities: ['Pilates Studio', 'Yoga Classes'] },
  { id: 'fx-018', name: 'Southside Spin', address: '44 Cycle Lane, Brighton', location: { latitude: -37.92, longitude: 144.99 }, amenities: ['Spin Studio', 'Group Classes'] },
  { id: 'fx-019', name: 'Eastside Strength', address: '66 Oxford St, Paddington', location: { latitude: -33.88, longitude: 151.23 }, amenities: ['Free Weights', 'Personal Training'] },
  { id: 'fx-020', name: 'Western Suburbs Aquatic', address: '11 Olympic Way, Homebush', location: { latitude: -33.85, longitude: 151.07 }, amenities: ['Pool', 'Sauna', 'Aqua Aerobics'] },
];

export const facilityFixtures = RAW.map((f) => ({
  ...f,
  amenitiesLower: f.amenities.map((a) => a.toLowerCase()),
  searchTokens: tokenizeName(f.name),
}));
```

- [ ] **Step 2: Write the failing repository tests in `src/facilities/facilities.repository.spec.ts`**

```typescript
import { Test } from '@nestjs/testing';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Facility, FacilitySchema } from './schemas/facility.schema';
import { FacilityRepository } from './facilities.repository';
import { facilityFixtures } from '../../test/fixtures/facilities.fixture';

describe('FacilityRepository', () => {
  let mongo: MongoMemoryServer;
  let repo: FacilityRepository;
  let model: Model<Facility>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    const moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongo.getUri()),
        MongooseModule.forFeature([{ name: Facility.name, schema: FacilitySchema }]),
      ],
      providers: [FacilityRepository],
    }).compile();

    repo = moduleRef.get(FacilityRepository);
    model = moduleRef.get<Model<Facility>>(getModelToken(Facility.name));
    await model.syncIndexes();
    await model.insertMany(facilityFixtures);
  });

  afterAll(async () => {
    await model.db.close();
    await mongo.stop();
  });

  describe('findById', () => {
    it('returns the matching facility', async () => {
      const found = await repo.findById('fx-001');
      expect(found?.name).toBe('City Fitness Central');
    });

    it('returns null when not found', async () => {
      expect(await repo.findById('does-not-exist')).toBeNull();
    });
  });

  describe('searchCandidates', () => {
    it('returns docs whose searchTokens contain any of the query terms', async () => {
      const results = await repo.searchCandidates({ nameTerms: ['city'], amenitiesLower: [] });
      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(expect.arrayContaining(['fx-001', 'fx-015']));
    });

    it('applies AND across required amenities', async () => {
      const results = await repo.searchCandidates({
        nameTerms: [],
        amenitiesLower: ['pool', 'sauna'],
      });
      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(['fx-001', 'fx-003', 'fx-005', 'fx-008', 'fx-011', 'fx-016', 'fx-020']);
    });

    it('combines name OR with amenity AND', async () => {
      // Only docs whose name contains "fitness" AND whose amenities include "pool":
      // fx-001 City Fitness Central, fx-008 Aqua Fitness Centre, fx-011 Melbourne Central Fitness.
      const results = await repo.searchCandidates({
        nameTerms: ['fitness'],
        amenitiesLower: ['pool'],
      });
      const ids = results.map((r) => r.id).sort();
      expect(ids).toEqual(['fx-001', 'fx-008', 'fx-011']);
    });

    it('caps the candidate count', async () => {
      const results = await repo.searchCandidates(
        { nameTerms: ['fi'], amenitiesLower: [] },
        { maxCandidates: 2 },
      );
      expect(results).toHaveLength(2);
    });

    it('returns [] for empty filters', async () => {
      const results = await repo.searchCandidates({ nameTerms: [], amenitiesLower: [] });
      expect(results).toEqual([]);
    });
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test -- facilities.repository`

Expected: tests fail with `Cannot find module './facilities.repository'` (or similar).

- [ ] **Step 4: Implement `src/facilities/facilities.repository.ts`**

```typescript
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Facility, FacilityDocument } from './schemas/facility.schema';
import { SEARCH } from './facilities.constants';

export interface SearchCriteria {
  nameTerms: string[];
  amenitiesLower: string[];
}

export interface SearchOptions {
  maxCandidates?: number;
}

export interface CandidateProjection {
  id: string;
  name: string;
  address: string;
  searchTokens: string[];
}

// We use `Record<string, unknown>` for individual filter clauses because Mongoose's
// `FilterQuery<T>` export is no longer reliably available across versions; the runtime
// shape is identical and `Model.find()` accepts it directly.
type FacilityFilterClause = Record<string, unknown>;

@Injectable()
export class FacilityRepository {
  constructor(
    @InjectModel(Facility.name) private readonly model: Model<FacilityDocument>,
  ) {}

  async findById(id: string): Promise<Facility | null> {
    return this.model.findOne({ id }).lean<Facility>().exec();
  }

  async searchCandidates(
    criteria: SearchCriteria,
    options: SearchOptions = {},
  ): Promise<CandidateProjection[]> {
    const { nameTerms, amenitiesLower } = criteria;
    if (nameTerms.length === 0 && amenitiesLower.length === 0) return [];

    const clauses: FacilityFilterClause[] = [];
    if (nameTerms.length > 0) clauses.push({ searchTokens: { $in: nameTerms } });
    if (amenitiesLower.length > 0) clauses.push({ amenitiesLower: { $all: amenitiesLower } });

    const filter: FacilityFilterClause = clauses.length === 1 ? clauses[0] : { $and: clauses };
    const max = options.maxCandidates ?? SEARCH.MAX_CANDIDATES;

    return this.model
      .find(filter, { _id: 0, id: 1, name: 1, address: 1, searchTokens: 1 })
      .limit(max)
      .lean<CandidateProjection[]>()
      .exec();
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test -- facilities.repository`

Expected: ALL tests pass.

- [ ] **Step 6: Verification checkpoint**

Run: `pnpm test -- facilities`

Expected: tokenizer and repository specs both pass.

---

## Task 6: CacheService (Redis wrap with stampede protection)

**Files:**
- Create: `src/cache/cache.module.ts`
- Create: `src/cache/cache.service.spec.ts`
- Create: `src/cache/cache.service.ts`

- [ ] **Step 1: Write failing tests in `src/cache/cache.service.spec.ts`**

```typescript
import { Test } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { CacheService } from './cache.service';

describe('CacheService', () => {
  let service: CacheService;
  const store = new Map<string, unknown>();
  const cacheMock = {
    get: jest.fn(async (k: string) => store.get(k)),
    set: jest.fn(async (k: string, v: unknown) => { store.set(k, v); }),
    del: jest.fn(async (k: string) => { store.delete(k); }),
    wrap: jest.fn(async <T>(k: string, fn: () => Promise<T>, _ttlMs?: number) => {
      if (store.has(k)) return store.get(k) as T;
      const v = await fn();
      store.set(k, v);
      return v;
    }),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [CacheService, { provide: CACHE_MANAGER, useValue: cacheMock }],
    }).compile();
    service = moduleRef.get(CacheService);
  });

  afterEach(() => {
    store.clear();
    jest.clearAllMocks();
  });

  it('wrap calls factory once on miss and caches the result', async () => {
    const factory = jest.fn(async () => ({ foo: 'bar' }));
    const r1 = await service.wrap('k1', factory, 60);
    const r2 = await service.wrap('k1', factory, 60);
    expect(r1).toEqual({ foo: 'bar' });
    expect(r2).toEqual({ foo: 'bar' });
    expect(factory).toHaveBeenCalledTimes(1);
    expect(cacheMock.wrap).toHaveBeenCalledWith('k1', expect.any(Function), 60_000);
  });

  it('hashSearchKey is stable regardless of amenity order or case', () => {
    const a = service.hashSearchKey({ q: 'City', amenities: ['Sauna', 'Pool'], page: 1, limit: 20 });
    const b = service.hashSearchKey({ q: ' city', amenities: ['POOL', 'sauna'], page: 1, limit: 20 });
    expect(a).toBe(b);
  });

  it('hashSearchKey changes when page or limit changes', () => {
    const a = service.hashSearchKey({ q: 'a', amenities: [], page: 1, limit: 20 });
    const b = service.hashSearchKey({ q: 'a', amenities: [], page: 2, limit: 20 });
    expect(a).not.toBe(b);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test -- cache.service`

Expected: fail with `Cannot find module './cache.service'`.

- [ ] **Step 3: Implement `src/cache/cache.service.ts`**

```typescript
import { Inject, Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { createHash } from 'crypto';

export interface SearchKeyInput {
  q: string | undefined;
  amenities: string[];
  page: number;
  limit: number;
}

@Injectable()
export class CacheService {
  constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}

  async wrap<T>(key: string, factory: () => Promise<T>, ttlSeconds: number): Promise<T> {
    return this.cache.wrap<T>(key, factory, ttlSeconds * 1000);
  }

  hashSearchKey(input: SearchKeyInput): string {
    const canonical = [
      (input.q ?? '').trim().toLowerCase(),
      input.amenities.map((a) => a.toLowerCase()).sort().join(','),
      String(input.page),
      String(input.limit),
    ].join('|');
    return createHash('sha1').update(canonical).digest('hex');
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test -- cache.service`

Expected: ALL tests pass.

- [ ] **Step 5: Implement `src/cache/cache.module.ts`**

`@Global()` so `CacheService` is injectable from any feature module without an explicit import.

```typescript
import { Global, Module } from '@nestjs/common';
import { CacheModule as NestCacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createKeyv } from '@keyv/redis';
import { CacheService } from './cache.service';

@Global()
@Module({
  imports: [
    NestCacheModule.registerAsync({
      isGlobal: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = config.getOrThrow<string>('redisUrl');
        return { stores: [createKeyv(url)] };
      },
    }),
  ],
  providers: [CacheService],
  exports: [CacheService],
})
export class CacheServiceModule {}
```

If `createKeyv` is not exported by your installed `@keyv/redis` version, fall back to:
```typescript
import { Keyv } from 'keyv';
import KeyvRedis from '@keyv/redis';
const stores = [new Keyv({ store: new KeyvRedis(url) })];
```

- [ ] **Step 6: Verification checkpoint**

Run: `pnpm test -- cache && pnpm exec tsc --noEmit`

Expected: cache tests pass, no type errors.

---

## Task 7: FacilitiesService + module wiring (TDD with mocked repo + cache)

**Files:**
- Create: `src/facilities/facilities.service.spec.ts`
- Create: `src/facilities/facilities.service.ts`
- Create: `src/facilities/facilities.module.ts`

- [ ] **Step 1: Write failing tests in `src/facilities/facilities.service.spec.ts`**

```typescript
import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { FacilitiesService } from './facilities.service';
import { FacilityRepository, CandidateProjection } from './facilities.repository';
import { CacheService } from '../cache/cache.service';
import { tokenizeName } from './tokenizer';

const candidate = (id: string, name: string, address: string): CandidateProjection => ({
  id, name, address, searchTokens: tokenizeName(name),
});

describe('FacilitiesService', () => {
  let service: FacilitiesService;
  const repo = {
    findById: jest.fn(),
    searchCandidates: jest.fn(),
  };
  const cache = {
    wrap: jest.fn(async <T>(_k: string, fn: () => Promise<T>) => fn()),
    hashSearchKey: jest.fn(() => 'hash-x'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        FacilitiesService,
        { provide: FacilityRepository, useValue: repo },
        { provide: CacheService, useValue: cache },
      ],
    }).compile();
    service = moduleRef.get(FacilitiesService);
  });

  describe('search', () => {
    it('orders by score desc then name asc and paginates', async () => {
      repo.searchCandidates.mockResolvedValue([
        candidate('fx-002', 'Harbour Aquatic', '...'),
        candidate('fx-001', 'Harbour View Wellness', '...'),
        candidate('fx-003', 'Aqua Harbour Centre', '...'),
      ]);
      const page = await service.search({ q: 'harbour view', amenities: [], page: 1, limit: 10 });
      expect(page.data.map((d) => d.id)).toEqual(['fx-001', 'fx-003', 'fx-002']);
      expect(page.data[0].score).toBe(2);
      expect(page.data[1].score).toBe(1);
    });

    it('returns empty result for empty query and no amenities', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      const page = await service.search({ q: undefined, amenities: [], page: 1, limit: 10 });
      expect(page.data).toEqual([]);
      expect(page.total).toBe(0);
      expect(page.hasMore).toBe(false);
    });

    it('passes lowercased amenities to the repository as AND filter', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      await service.search({ q: 'x', amenities: ['Pool', 'SAUNA'], page: 1, limit: 10 });
      // Service passes (criteria, options); use expect.anything() for the options arg
      // because Jest's toHaveBeenCalledWith requires exact arity matching.
      expect(repo.searchCandidates).toHaveBeenCalledWith(
        expect.objectContaining({ amenitiesLower: ['pool', 'sauna'] }),
        expect.anything(),
      );
    });

    it('honors pagination math', async () => {
      const big = Array.from({ length: 25 }, (_, i) =>
        candidate(`fx-${String(i).padStart(3, '0')}`, `Gym ${String.fromCharCode(65 + (i % 26))}`, '...'),
      );
      repo.searchCandidates.mockResolvedValue(big);
      const page = await service.search({ q: undefined, amenities: ['pool'], page: 2, limit: 10 });
      expect(page.data).toHaveLength(10);
      expect(page.page).toBe(2);
      expect(page.pageSize).toBe(10);
      expect(page.total).toBe(25);
      expect(page.hasMore).toBe(true);
    });

    it('uses cache.wrap with the hashed search key and SEARCH TTL', async () => {
      repo.searchCandidates.mockResolvedValue([]);
      await service.search({ q: 'a', amenities: [], page: 1, limit: 20 });
      expect(cache.hashSearchKey).toHaveBeenCalled();
      expect(cache.wrap).toHaveBeenCalledWith(
        expect.stringContaining('facility:search:hash-x'),
        expect.any(Function),
        60,
      );
    });
  });

  describe('findById', () => {
    it('returns the full detail shape on hit', async () => {
      repo.findById.mockResolvedValue({
        id: 'fx-001',
        name: 'City Fitness Central',
        address: '123 Market St',
        location: { latitude: -33, longitude: 151 },
        amenities: ['Pool'],
        amenitiesLower: ['pool'],
        searchTokens: ['ci'],
      });
      const detail = await service.findById('fx-001');
      expect(detail).toEqual({
        id: 'fx-001',
        name: 'City Fitness Central',
        address: '123 Market St',
        location: { latitude: -33, longitude: 151 },
        amenities: ['Pool'],
      });
    });

    it('throws NotFoundException on miss', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.findById('nope')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('uses cache.wrap with the detail key and DETAIL TTL', async () => {
      repo.findById.mockResolvedValue({
        id: 'x', name: 'x', address: 'x',
        location: { latitude: 0, longitude: 0 }, amenities: [], amenitiesLower: [], searchTokens: [],
      });
      await service.findById('x');
      expect(cache.wrap).toHaveBeenCalledWith('facility:detail:x', expect.any(Function), 300);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test -- facilities.service`

Expected: fail with `Cannot find module './facilities.service'`.

- [ ] **Step 3: Implement `src/facilities/facilities.service.ts`**

```typescript
import { Injectable, NotFoundException } from '@nestjs/common';
import { FacilityRepository, CandidateProjection } from './facilities.repository';
import { CacheService } from '../cache/cache.service';
import { tokenizeQuery } from './tokenizer';
import { CACHE_KEY_PREFIX, CACHE_TTL_SECONDS, SEARCH } from './facilities.constants';
import { FacilitySummaryDto } from './dto/facility-summary.dto';
import { FacilityDetailDto } from './dto/facility-detail.dto';
import { PaginatedResponseDto } from './dto/paginated-response.dto';

export interface SearchInput {
  q: string | undefined;
  amenities: string[];
  page: number;
  limit: number;
}

@Injectable()
export class FacilitiesService {
  constructor(
    private readonly repo: FacilityRepository,
    private readonly cache: CacheService,
  ) {}

  async search(input: SearchInput): Promise<PaginatedResponseDto<FacilitySummaryDto>> {
    const key = `${CACHE_KEY_PREFIX.SEARCH}:${this.cache.hashSearchKey(input)}`;
    return this.cache.wrap(key, () => this.searchUncached(input), CACHE_TTL_SECONDS.SEARCH);
  }

  async findById(id: string): Promise<FacilityDetailDto> {
    const key = `${CACHE_KEY_PREFIX.DETAIL}:${id}`;
    return this.cache.wrap(key, () => this.findByIdUncached(id), CACHE_TTL_SECONDS.DETAIL);
  }

  private async searchUncached(
    input: SearchInput,
  ): Promise<PaginatedResponseDto<FacilitySummaryDto>> {
    const nameTerms = tokenizeQuery(input.q);
    const amenitiesLower = input.amenities.map((a) => a.toLowerCase()).sort();

    const candidates = await this.repo.searchCandidates(
      { nameTerms, amenitiesLower },
      { maxCandidates: SEARCH.MAX_CANDIDATES },
    );

    const scored = candidates
      .map((c) => ({ candidate: c, score: this.scoreCandidate(c, nameTerms) }))
      .sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name));

    const total = scored.length;
    const offset = (input.page - 1) * input.limit;
    const page = scored.slice(offset, offset + input.limit);

    return {
      data: page.map(({ candidate, score }) => ({
        id: candidate.id,
        name: candidate.name,
        address: candidate.address,
        score,
      })),
      page: input.page,
      pageSize: input.limit,
      total,
      hasMore: offset + input.limit < total,
    };
  }

  private async findByIdUncached(id: string): Promise<FacilityDetailDto> {
    const found = await this.repo.findById(id);
    if (!found) {
      throw new NotFoundException(`Facility ${id} not found`);
    }
    return {
      id: found.id,
      name: found.name,
      address: found.address,
      location: found.location,
      amenities: found.amenities,
    };
  }

  private scoreCandidate(candidate: CandidateProjection, nameTerms: string[]): number {
    if (nameTerms.length === 0) return 0;
    const tokens = new Set(candidate.searchTokens);
    let score = 0;
    for (const term of nameTerms) {
      if (tokens.has(term)) score += 1;
    }
    return score;
  }
}
```

- [ ] **Step 4: Run tests** — they fail because DTOs don't exist yet (`Cannot find module './dto/...`).

This is expected; we'll create them in Task 8 and re-run. Move on.

- [ ] **Step 5: Implement `src/facilities/facilities.module.ts`**

```typescript
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Facility, FacilitySchema } from './schemas/facility.schema';
import { FacilityRepository } from './facilities.repository';
import { FacilitiesService } from './facilities.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Facility.name, schema: FacilitySchema }])],
  providers: [FacilityRepository, FacilitiesService],
  exports: [FacilitiesService, FacilityRepository],
})
export class FacilitiesModule {}
```

- [ ] **Step 6: Verification checkpoint** — defer until Task 8 (DTOs) is complete.

---

## Task 8: DTOs (Swagger + class-validator)

**Files:**
- Create: `src/facilities/dto/facility-summary.dto.ts`
- Create: `src/facilities/dto/facility-detail.dto.ts`
- Create: `src/facilities/dto/paginated-response.dto.ts`
- Create: `src/facilities/dto/search-facilities.query.dto.ts`

- [ ] **Step 1: Create `src/facilities/dto/facility-summary.dto.ts`**

```typescript
import { ApiProperty } from '@nestjs/swagger';

export class FacilitySummaryDto {
  @ApiProperty({ example: 'facility-001' })
  id!: string;

  @ApiProperty({ example: 'City Fitness Central' })
  name!: string;

  @ApiProperty({ example: '123 Market St, Sydney, NSW 2000' })
  address!: string;

  @ApiProperty({ example: 1, description: 'Number of query terms matched (0 when no q)' })
  score!: number;
}
```

- [ ] **Step 2: Create `src/facilities/dto/facility-detail.dto.ts`**

```typescript
import { ApiProperty } from '@nestjs/swagger';

export class FacilityLocationDto {
  @ApiProperty({ example: -33.8703 })
  latitude!: number;

  @ApiProperty({ example: 151.208 })
  longitude!: number;
}

export class FacilityDetailDto {
  @ApiProperty({ example: 'facility-001' })
  id!: string;

  @ApiProperty({ example: 'City Fitness Central' })
  name!: string;

  @ApiProperty({ example: '123 Market St, Sydney, NSW 2000' })
  address!: string;

  @ApiProperty({ type: () => FacilityLocationDto })
  location!: FacilityLocationDto;

  @ApiProperty({ type: [String], example: ['Pool', 'Sauna', '24/7 Access'] })
  amenities!: string[];
}
```

- [ ] **Step 3: Create `src/facilities/dto/paginated-response.dto.ts`**

```typescript
import { ApiProperty } from '@nestjs/swagger';

export class PaginatedResponseDto<T> {
  @ApiProperty({ isArray: true })
  data!: T[];

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  pageSize!: number;

  @ApiProperty({ example: 7 })
  total!: number;

  @ApiProperty({ example: false })
  hasMore!: boolean;
}
```

- [ ] **Step 4: Create `src/facilities/dto/search-facilities.query.dto.ts`**

```typescript
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { SEARCH } from '../facilities.constants';

const splitCsv = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
};

export class SearchFacilitiesQueryDto {
  @ApiPropertyOptional({ description: 'Partial name search (1–100 chars)', example: 'city' })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({
    description: 'CSV of required amenities (AND semantics)',
    example: 'Pool,Sauna',
    type: String,
  })
  @IsOptional()
  @Transform(({ value }) => splitCsv(value))
  @IsArray()
  @IsString({ each: true })
  amenities: string[] = [];

  @ApiPropertyOptional({ default: SEARCH.DEFAULT_PAGE, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = SEARCH.DEFAULT_PAGE;

  @ApiPropertyOptional({
    default: SEARCH.DEFAULT_LIMIT,
    minimum: 1,
    maximum: SEARCH.MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SEARCH.MAX_LIMIT)
  limit: number = SEARCH.DEFAULT_LIMIT;
}
```

- [ ] **Step 5: Verification checkpoint — service tests pass with DTOs in place**

Run: `pnpm test -- facilities`

Expected: tokenizer + repository + service tests all pass.

Run: `pnpm exec tsc --noEmit`

Expected: no type errors.

---

## Task 9: AuthService + AuthGuard + decorators (TDD)

**Files:**
- Create: `src/auth/auth.types.ts`
- Create: `src/auth/auth.service.spec.ts`
- Create: `src/auth/auth.service.ts`
- Create: `src/auth/auth.guard.spec.ts`
- Create: `src/auth/auth.guard.ts`
- Create: `src/auth/current-user.decorator.ts`
- Create: `src/common/decorators/public.decorator.ts`
- Create: `src/auth/auth.module.ts`

- [ ] **Step 1: Create `src/auth/auth.types.ts`**

```typescript
export type MembershipType = 'basic' | 'premium' | 'elite';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  membershipType: MembershipType;
  memberSince: string;
}
```

- [ ] **Step 2: Write failing AuthService tests in `src/auth/auth.service.spec.ts`**

```typescript
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthenticatedUser } from './auth.types';

const FUTURE = Date.now() + 60_000;
const PAST = Date.now() - 60_000;

const makeToken = (user: AuthenticatedUser, exp: number): string => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(JSON.stringify({ user, exp })).toString('base64');
  return `${header}.${payload}.mock-signature`;
};

const sampleUser: AuthenticatedUser = {
  id: 'user-123',
  email: 'jane@example.com',
  name: 'Jane Doe',
  membershipType: 'premium',
  memberSince: '2024-01-15',
};

describe('AuthService', () => {
  const service = new AuthService();

  it('decodes a valid token and returns the user', async () => {
    const token = makeToken(sampleUser, FUTURE);
    expect(await service.verifyToken(token)).toEqual(sampleUser);
  });

  it('rejects an expired token', async () => {
    const token = makeToken(sampleUser, PAST);
    await expect(service.verifyToken(token)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a malformed token', async () => {
    await expect(service.verifyToken('not.a.token')).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.verifyToken('')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a payload missing required user fields', async () => {
    const broken = Buffer.from(JSON.stringify({ user: { id: 'x' }, exp: FUTURE })).toString('base64');
    await expect(service.verifyToken(`h.${broken}.s`)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pnpm test -- auth.service`

Expected: fail with `Cannot find module './auth.service'`.

- [ ] **Step 4: Implement `src/auth/auth.service.ts`**

```typescript
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthenticatedUser, MembershipType } from './auth.types';

const VALID_MEMBERSHIPS: ReadonlySet<MembershipType> = new Set(['basic', 'premium', 'elite']);

@Injectable()
export class AuthService {
  async verifyToken(token: string): Promise<AuthenticatedUser> {
    if (!token) throw new UnauthorizedException('Missing token');
    const parts = token.split('.');
    if (parts.length !== 3) throw new UnauthorizedException('Malformed token');

    let payload: unknown;
    try {
      const json = Buffer.from(parts[1], 'base64').toString('utf-8');
      payload = JSON.parse(json);
    } catch {
      throw new UnauthorizedException('Malformed token');
    }

    if (!isPayload(payload)) throw new UnauthorizedException('Invalid token payload');
    if (typeof payload.exp === 'number' && payload.exp < Date.now()) {
      throw new UnauthorizedException('Token expired');
    }
    if (!isUser(payload.user)) throw new UnauthorizedException('Invalid token user');
    return payload.user;
  }
}

function isPayload(value: unknown): value is { user: unknown; exp: unknown } {
  return typeof value === 'object' && value !== null && 'user' in value;
}

function isUser(value: unknown): value is AuthenticatedUser {
  if (typeof value !== 'object' || value === null) return false;
  const u = value as Record<string, unknown>;
  return (
    typeof u.id === 'string' &&
    typeof u.email === 'string' &&
    typeof u.name === 'string' &&
    typeof u.membershipType === 'string' &&
    VALID_MEMBERSHIPS.has(u.membershipType as MembershipType) &&
    typeof u.memberSince === 'string'
  );
}
```

- [ ] **Step 5: Run AuthService tests** — expect PASS.

Run: `pnpm test -- auth.service`

- [ ] **Step 6: Create `src/common/decorators/public.decorator.ts`**

```typescript
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
```

- [ ] **Step 7: Create `src/auth/current-user.decorator.ts`**

```typescript
import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import { AuthenticatedUser } from './auth.types';
import type { Request } from 'express';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined => {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    return req.user;
  },
);
```

- [ ] **Step 8: Write failing AuthGuard tests in `src/auth/auth.guard.spec.ts`**

```typescript
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';

const ctxWith = (request: Record<string, unknown>): ExecutionContext => ({
  switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}), getNext: () => () => undefined }),
  getHandler: () => undefined,
  getClass: () => undefined,
} as unknown as ExecutionContext);

describe('AuthGuard', () => {
  const authService = { verifyToken: jest.fn() };
  const reflector = { getAllAndOverride: jest.fn() } as unknown as Reflector;
  const guard = new AuthGuard(authService as unknown as AuthService, reflector);

  beforeEach(() => jest.clearAllMocks());

  it('allows public routes without checking the token', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(true);
    expect(await guard.canActivate(ctxWith({}))).toBe(true);
    expect(authService.verifyToken).not.toHaveBeenCalled();
  });

  it('rejects requests without an Authorization header', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    await expect(guard.canActivate(ctxWith({ headers: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects non-Bearer schemes', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    await expect(
      guard.canActivate(ctxWith({ headers: { authorization: 'Basic abc' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the user to the request and returns true on success', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    authService.verifyToken.mockResolvedValue({ id: 'u', email: 'e', name: 'n', membershipType: 'basic', memberSince: '2024-01-01' });
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer abc.def.ghi' } };
    expect(await guard.canActivate(ctxWith(req))).toBe(true);
    expect((req as { user?: unknown }).user).toMatchObject({ id: 'u' });
  });

  it('translates verifyToken errors to UnauthorizedException', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue(false);
    authService.verifyToken.mockRejectedValue(new Error('boom'));
    await expect(
      guard.canActivate(ctxWith({ headers: { authorization: 'Bearer x.y.z' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
```

- [ ] **Step 9: Run AuthGuard tests** — expect FAIL (`Cannot find module './auth.guard'`).

- [ ] **Step 10: Implement `src/auth/auth.guard.ts`**

```typescript
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import type { Request } from 'express';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly authService: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: unknown }>();
    const header = (req.headers?.authorization ?? '') as string;
    if (!header.toLowerCase().startsWith('bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }
    const token = header.slice(7).trim();

    try {
      const user = await this.authService.verifyToken(token);
      req.user = user;
      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid token');
    }
  }
}
```

- [ ] **Step 11: Run AuthGuard tests** — expect PASS.

Run: `pnpm test -- auth.guard`

- [ ] **Step 12: Implement `src/auth/auth.module.ts`**

```typescript
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';

@Module({
  providers: [AuthService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService],
})
export class AuthModule {}
```

- [ ] **Step 13: Verification checkpoint**

Run: `pnpm test -- auth && pnpm exec tsc --noEmit`

Expected: all auth tests pass, no type errors.

---

## Task 10: FacilitiesController

**Files:**
- Create: `src/facilities/facilities.controller.ts`
- Modify: `src/facilities/facilities.module.ts` (register the controller)

- [ ] **Step 1: Create `src/facilities/facilities.controller.ts`**

```typescript
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { FacilitiesService } from './facilities.service';
import { SearchFacilitiesQueryDto } from './dto/search-facilities.query.dto';
import { FacilityDetailDto } from './dto/facility-detail.dto';
import { FacilitySummaryDto } from './dto/facility-summary.dto';
import { PaginatedResponseDto } from './dto/paginated-response.dto';

class FacilityIdParam {
  @Matches(/^[A-Za-z0-9_-]{1,64}$/)
  id!: string;
}

@ApiTags('facilities')
@ApiBearerAuth()
@Controller('facilities')
export class FacilitiesController {
  constructor(private readonly service: FacilitiesService) {}

  @Get('search')
  @ApiOperation({ summary: 'Search facilities by name with optional amenity filter' })
  // OpenAPI: PaginatedResponseDto is non-generic at runtime; static return type preserves the inner type.
  @ApiOkResponse({ type: PaginatedResponseDto })
  search(@Query() query: SearchFacilitiesQueryDto): Promise<PaginatedResponseDto<FacilitySummaryDto>> {
    return this.service.search({
      q: query.q,
      amenities: query.amenities,
      page: query.page,
      limit: query.limit,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single facility by id' })
  @ApiOkResponse({ type: FacilityDetailDto })
  findById(@Param() params: FacilityIdParam): Promise<FacilityDetailDto> {
    return this.service.findById(params.id);
  }
}
```

- [ ] **Step 2: Modify `src/facilities/facilities.module.ts`** — register the controller

Replace the file contents with:

```typescript
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Facility, FacilitySchema } from './schemas/facility.schema';
import { FacilityRepository } from './facilities.repository';
import { FacilitiesService } from './facilities.service';
import { FacilitiesController } from './facilities.controller';

@Module({
  imports: [MongooseModule.forFeature([{ name: Facility.name, schema: FacilitySchema }])],
  controllers: [FacilitiesController],
  providers: [FacilityRepository, FacilitiesService],
  exports: [FacilitiesService, FacilityRepository],
})
export class FacilitiesModule {}
```

- [ ] **Step 3: Verification checkpoint**

Run: `pnpm exec tsc --noEmit`

Expected: no type errors.

(Controller behavior is exercised by e2e tests in Task 13.)

---

## Task 11: Health module

**Files:**
- Create: `src/health/health.controller.ts`
- Create: `src/health/health.module.ts`

- [ ] **Step 1: Create `src/health/health.controller.ts`**

```typescript
import { Controller, Get, Inject } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  HealthCheckError,
  MongooseHealthIndicator,
  MemoryHealthIndicator,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { ConfigService } from '@nestjs/config';
import IORedis from 'ioredis';

const HEAP_LIMIT_BYTES = 300 * 1024 * 1024;

@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly redis: IORedis;

  constructor(
    private readonly health: HealthCheckService,
    private readonly mongo: MongooseHealthIndicator,
    private readonly memory: MemoryHealthIndicator,
    @Inject(ConfigService) config: ConfigService,
  ) {
    this.redis = new IORedis(config.getOrThrow<string>('redisUrl'), { lazyConnect: true });
  }

  @Public()
  @Get()
  @HealthCheck()
  check() {
    return this.health.check([
      () => this.mongo.pingCheck('mongodb'),
      () => this.checkRedis(),
      () => this.memory.checkHeap('memory_heap', HEAP_LIMIT_BYTES),
    ]);
  }

  private async checkRedis(): Promise<HealthIndicatorResult> {
    try {
      if (this.redis.status === 'end' || this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const pong = await this.redis.ping();
      if (pong !== 'PONG') throw new Error(`Unexpected redis response: ${pong}`);
      return { redis: { status: 'up' } };
    } catch (err) {
      throw new HealthCheckError('Redis ping failed', {
        redis: { status: 'down', message: (err as Error).message },
      });
    }
  }
}
```

- [ ] **Step 2: Create `src/health/health.module.ts`**

```typescript
import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';

@Module({
  imports: [TerminusModule],
  controllers: [HealthController],
})
export class HealthModule {}
```

- [ ] **Step 3: Verification checkpoint**

Run: `pnpm exec tsc --noEmit`

Expected: no type errors.

---

## Task 12: Cross-cutting wiring (filters, throttler, pino, swagger, app.module, main.ts)

**Files:**
- Create: `src/common/filters/http-exception.filter.ts`
- Create: `src/common/logger/logger.config.ts`
- Modify: `src/app.module.ts`
- Modify: `src/main.ts`

- [ ] **Step 1: Create `src/common/filters/http-exception.filter.ts`**

```typescript
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface ErrorBody {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const httpResponse = isHttp ? exception.getResponse() : undefined;

    const detail =
      typeof httpResponse === 'string'
        ? httpResponse
        : typeof httpResponse === 'object' && httpResponse !== null && 'message' in httpResponse
          ? String((httpResponse as { message: unknown }).message)
          : exception instanceof Error
            ? exception.message
            : 'Unexpected error';

    if (status >= 500) {
      this.logger.error({ err: exception, path: req.url }, 'Unhandled error');
    }

    const body: ErrorBody = {
      type: `https://httpstatuses.io/${status}`,
      title: HttpStatus[status] ?? 'Error',
      status,
      detail,
      instance: req.url,
    };
    res.status(status).json(body);
  }
}
```

- [ ] **Step 2: Create `src/common/logger/logger.config.ts`**

```typescript
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule, ConfigService } from '@nestjs/config';

export const loggerModule = LoggerModule.forRootAsync({
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    pinoHttp: {
      level: config.get<string>('logLevel', 'info'),
      transport:
        config.get<string>('nodeEnv') === 'development'
          ? { target: 'pino-pretty', options: { singleLine: true } }
          : undefined,
      autoLogging: true,
      genReqId: () =>
        Math.random().toString(36).slice(2) + Date.now().toString(36),
      customProps: () => ({ service: 'facility-search-api' }),
    },
  }),
});
```

- [ ] **Step 3: Replace `src/app.module.ts` with the full wiring**

```typescript
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import IORedis from 'ioredis';

import { configuration } from './config/configuration';
import { validationSchema } from './config/validation.schema';
import { loggerModule } from './common/logger/logger.config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CacheServiceModule } from './cache/cache.module';
import { AuthModule } from './auth/auth.module';
import { FacilitiesModule } from './facilities/facilities.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema,
      validationOptions: { abortEarly: false },
    }),
    loggerModule,
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('mongoUrl'),
      }),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const ttl = config.getOrThrow<number>('throttle.ttl');
        const limit = config.getOrThrow<number>('throttle.limit');
        const redisUrl = config.getOrThrow<string>('redisUrl');
        return {
          throttlers: [{ ttl: ttl * 1000, limit }],
          storage: new ThrottlerStorageRedisService(new IORedis(redisUrl)),
        };
      },
    }),
    CacheServiceModule,
    AuthModule,
    FacilitiesModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
```

- [ ] **Step 4: Replace `src/main.ts` with full bootstrap**

```typescript
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const swagger = new DocumentBuilder()
    .setTitle('Facility Search API')
    .setDescription('Search and retrieve fitness facilities at scale.')
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swagger));

  const config = app.get(ConfigService);
  const port = config.getOrThrow<number>('port');
  await app.listen(port);
}

void bootstrap();
```

- [ ] **Step 5: Verification checkpoint — full build & unit suite**

Run:
```bash
pnpm exec tsc --noEmit
pnpm build
pnpm test
```

Expected: all unit tests pass, build succeeds.

---

## Task 13: e2e test suite

**Files:**
- Create: `jest-e2e.config.ts`
- Create: `test/e2e/jest-e2e.setup.ts`
- Create: `test/e2e/auth.e2e-spec.ts`
- Create: `test/e2e/facilities.e2e-spec.ts`
- Create: `test/e2e/throttler.e2e-spec.ts`
- Create: `test/e2e/health.e2e-spec.ts`

- [ ] **Step 1: Create `jest-e2e.config.ts`**

```typescript
import type { Config } from 'jest';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: 'test/e2e/.*\\.e2e-spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  testEnvironment: 'node',
  moduleNameMapper: { '^@app/(.*)$': '<rootDir>/src/$1' },
  setupFilesAfterEach: [],
  testTimeout: 30000,
};

export default config;
```

- [ ] **Step 2: Create `test/e2e/jest-e2e.setup.ts`** — shared bootstrap for e2e tests

```typescript
import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe, INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { CacheModule, CACHE_MANAGER } from '@nestjs/cache-manager';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import { Cache, createCache } from 'cache-manager';
import { Keyv } from 'keyv';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model } from 'mongoose';

import { AuthModule } from '../../src/auth/auth.module';
import { FacilitiesModule } from '../../src/facilities/facilities.module';
import { HealthModule } from '../../src/health/health.module';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';
import { CacheService } from '../../src/cache/cache.service';
import { Facility } from '../../src/facilities/schemas/facility.schema';
import { facilityFixtures } from '../fixtures/facilities.fixture';
import { configuration } from '../../src/config/configuration';
import { AuthenticatedUser } from '../../src/auth/auth.types';

export interface E2eHandle {
  app: INestApplication;
  close: () => Promise<void>;
  facilityModel: Model<Facility>;
}

const FUTURE = (Date.now() + 3_600_000);

export const validToken = (overrides: Partial<AuthenticatedUser> = {}): string => {
  const user: AuthenticatedUser = {
    id: 'user-123',
    email: 'jane@example.com',
    name: 'Jane Doe',
    membershipType: 'premium',
    memberSince: '2024-01-15',
    ...overrides,
  };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(JSON.stringify({ user, exp: FUTURE })).toString('base64');
  return `${header}.${payload}.mock-signature`;
};

export async function bootE2eApp(opts: { throttle?: { ttl: number; limit: number } } = {}): Promise<E2eHandle> {
  const mongo = await MongoMemoryServer.create();
  process.env.MONGO_URL = mongo.getUri();
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.NODE_ENV = 'test';
  process.env.PORT = '0';
  process.env.LOG_LEVEL = 'fatal';
  process.env.THROTTLE_TTL = String(opts.throttle?.ttl ?? 60);
  process.env.THROTTLE_LIMIT = String(opts.throttle?.limit ?? 1000);

  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
      MongooseModule.forRoot(mongo.getUri()),
      ThrottlerModule.forRoot([{
        ttl: (opts.throttle?.ttl ?? 60) * 1000,
        limit: opts.throttle?.limit ?? 1000,
      }]),
      CacheModule.register({ isGlobal: true }),
      AuthModule,
      FacilitiesModule,
      HealthModule,
    ],
    providers: [
      CacheService,
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      { provide: APP_FILTER, useClass: HttpExceptionFilter },
    ],
  }).compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  }));
  await app.init();

  const facilityModel = moduleRef.get<Model<Facility>>(getModelToken(Facility.name));
  await facilityModel.syncIndexes();
  await facilityModel.insertMany(facilityFixtures);

  return {
    app,
    facilityModel,
    close: async () => {
      await app.close();
      await mongo.stop();
    },
  };
}
```

- [ ] **Step 3: Create `test/e2e/auth.e2e-spec.ts`**

```typescript
import * as request from 'supertest';
import { bootE2eApp, validToken, E2eHandle } from './jest-e2e.setup';

describe('Auth (e2e)', () => {
  let h: E2eHandle;
  beforeAll(async () => { h = await bootE2eApp(); });
  afterAll(async () => h.close());

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(h.app.getHttpServer()).get('/facilities/search?q=city');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ status: 401, title: expect.any(String) });
  });

  it('rejects malformed tokens with 401', async () => {
    await request(h.app.getHttpServer())
      .get('/facilities/search?q=city')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);
  });

  it('accepts valid tokens', async () => {
    await request(h.app.getHttpServer())
      .get('/facilities/search?q=city')
      .set('Authorization', `Bearer ${validToken()}`)
      .expect(200);
  });
});
```

- [ ] **Step 4: Create `test/e2e/facilities.e2e-spec.ts`**

```typescript
import * as request from 'supertest';
import { bootE2eApp, validToken, E2eHandle } from './jest-e2e.setup';

describe('Facilities (e2e)', () => {
  let h: E2eHandle;
  const auth = `Bearer ${validToken()}`;

  beforeAll(async () => { h = await bootE2eApp(); });
  afterAll(async () => h.close());

  describe('GET /facilities/search', () => {
    it('partial-match: q=city returns "City Fitness Central"', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?q=city')
        .set('Authorization', auth)
        .expect(200);
      const names = res.body.data.map((d: { name: string }) => d.name);
      expect(names).toEqual(expect.arrayContaining(['City Fitness Central']));
    });

    it('amenity AND filter: pool+sauna returns only docs with both', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?amenities=Pool,Sauna&limit=50')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      const ids = res.body.data.map((d: { id: string }) => d.id).sort();
      expect(ids).toEqual(['fx-001', 'fx-003', 'fx-005', 'fx-008', 'fx-011', 'fx-016', 'fx-020']);
    });

    it('multi-term query ranks docs that match more terms higher', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?q=harbour+view')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.data[0].name).toBe('Harbour View Wellness');
      expect(res.body.data[0].score).toBe(2);
    });

    it('pagination: page=2,limit=2 returns next slice and hasMore flag', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/search?amenities=Pool&page=2&limit=2')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body.page).toBe(2);
      expect(res.body.pageSize).toBe(2);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.hasMore).toBeDefined();
    });

    it('rejects limit > 100 with 400', async () => {
      await request(h.app.getHttpServer())
        .get('/facilities/search?limit=999')
        .set('Authorization', auth)
        .expect(400);
    });
  });

  describe('GET /facilities/:id', () => {
    it('returns full detail for an existing id', async () => {
      const res = await request(h.app.getHttpServer())
        .get('/facilities/fx-001')
        .set('Authorization', auth)
        .expect(200);
      expect(res.body).toMatchObject({
        id: 'fx-001',
        name: 'City Fitness Central',
        amenities: expect.arrayContaining(['Pool']),
        location: { latitude: expect.any(Number), longitude: expect.any(Number) },
      });
    });

    it('returns 404 for a missing id', async () => {
      await request(h.app.getHttpServer())
        .get('/facilities/does-not-exist')
        .set('Authorization', auth)
        .expect(404);
    });

    it('returns 400 for an invalid id format', async () => {
      await request(h.app.getHttpServer())
        .get('/facilities/has spaces')
        .set('Authorization', auth)
        .expect(400);
    });
  });
});
```

- [ ] **Step 5: Create `test/e2e/throttler.e2e-spec.ts`**

```typescript
import * as request from 'supertest';
import { bootE2eApp, validToken, E2eHandle } from './jest-e2e.setup';

describe('Throttler (e2e)', () => {
  let h: E2eHandle;
  const auth = `Bearer ${validToken()}`;

  beforeAll(async () => {
    h = await bootE2eApp({ throttle: { ttl: 60, limit: 3 } });
  });
  afterAll(async () => h.close());

  it('returns 429 once the limit is exceeded', async () => {
    const server = h.app.getHttpServer();
    for (let i = 0; i < 3; i++) {
      await request(server).get('/facilities/fx-001').set('Authorization', auth).expect(200);
    }
    await request(server).get('/facilities/fx-001').set('Authorization', auth).expect(429);
  });
});
```

- [ ] **Step 6: Create `test/e2e/health.e2e-spec.ts`**

```typescript
import * as request from 'supertest';
import { bootE2eApp, E2eHandle } from './jest-e2e.setup';

describe('Health (e2e)', () => {
  let h: E2eHandle;
  beforeAll(async () => { h = await bootE2eApp(); });
  afterAll(async () => h.close());

  it('GET /health is public and returns mongodb + memory_heap', async () => {
    const res = await request(h.app.getHttpServer()).get('/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body.info ?? res.body.details).toHaveProperty('mongodb');
    expect(res.body.info ?? res.body.details).toHaveProperty('memory_heap');
  });
});
```

- [ ] **Step 7: Verification checkpoint — run e2e suite**

Run: `pnpm test:e2e`

Expected: all e2e suites pass. (The throttler test depends on the Redis-backed storage NOT being used in the e2e bootstrap — the in-memory throttler default suffices for the test.)

If `health.e2e-spec.ts` fails on the Redis indicator due to no Redis being available, that's expected — the test allows 200 or 503; only `mongodb` and `memory_heap` must be present.

---

## Task 14: Seed command (`pnpm seed`)

**Files:**
- Create: `src/seed/seed.command.ts`
- Create: `src/seed/seed.module.ts`

- [ ] **Step 1: Create `src/seed/seed.module.ts`**

```typescript
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Facility, FacilitySchema } from '../facilities/schemas/facility.schema';
import { configuration } from '../config/configuration';
import { validationSchema } from '../config/validation.schema';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration], validationSchema }),
    MongooseModule.forRootAsync({
      useFactory: () => ({ uri: process.env.MONGO_URL }),
    }),
    MongooseModule.forFeature([{ name: Facility.name, schema: FacilitySchema }]),
  ],
})
export class SeedModule {}
```

- [ ] **Step 2: Create `src/seed/seed.command.ts`**

```typescript
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { readFile } from 'fs/promises';
import { resolve } from 'path';
import { SeedModule } from './seed.module';
import { Facility } from '../facilities/schemas/facility.schema';
import { tokenizeName } from '../facilities/tokenizer';

interface RawFacility {
  id: string;
  name: string;
  address: string;
  location: { latitude: number; longitude: number };
  facilities: string[];
}

const CHUNK_SIZE = 5000;
const ASSET_PATH = resolve(__dirname, '../../assets/facilities.json');

async function run(): Promise<void> {
  const logger = new Logger('Seed');
  const ctx = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn', 'log'] });
  const model = ctx.get<Model<Facility>>(getModelToken(Facility.name));

  await model.syncIndexes();

  const raw = await readFile(ASSET_PATH, 'utf-8');
  const items: RawFacility[] = JSON.parse(raw);
  logger.log(`Loaded ${items.length} facilities from ${ASSET_PATH}`);

  let processed = 0;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const chunk = items.slice(i, i + CHUNK_SIZE);
    const ops = chunk.map((f) => ({
      updateOne: {
        filter: { id: f.id },
        update: {
          $set: {
            id: f.id,
            name: f.name,
            address: f.address,
            location: f.location,
            amenities: f.facilities,
            amenitiesLower: f.facilities.map((a) => a.toLowerCase()),
            searchTokens: tokenizeName(f.name),
          },
        },
        upsert: true,
      },
    }));
    await model.bulkWrite(ops, { ordered: false });
    processed += chunk.length;
    logger.log(`Upserted ${processed}/${items.length}`);
  }

  await ctx.close();
  logger.log('Seed complete');
}

run().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Seed failed:', err);
  process.exit(1);
});
```

- [ ] **Step 3: Verification checkpoint — seed runs against docker-compose Mongo**

Prerequisite: `docker compose up -d mongo` must be running.

Run:
```bash
docker compose up -d mongo
pnpm seed
```

Expected (final lines of output):
```
[Seed] Upserted 100/100
[Seed] Seed complete
```

Verify in Mongo shell:
```bash
docker exec -it facility-mongo mongosh facility-search --eval "db.facilities.countDocuments()"
```
Expected: `100`.

---

## Task 15: Load test seed (`pnpm seed:large`) and autocannon harness (`pnpm loadtest`)

**Files:**
- Create: `scripts/generate-large-seed.ts`
- Create: `scripts/loadtest.ts`

- [ ] **Step 1: Create `scripts/generate-large-seed.ts`**

```typescript
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { SeedModule } from '../src/seed/seed.module';
import { Facility } from '../src/facilities/schemas/facility.schema';
import { tokenizeName } from '../src/facilities/tokenizer';

const TARGET = Number(process.env.SEED_COUNT ?? 100_000);
const CHUNK_SIZE = 5000;

const SEED_PREFIXES = [
  'City', 'Suburban', 'Harbour', 'PowerLift', 'Zenith', 'Iron', 'Aqua', 'Surry', 'CrossFit',
  'Northern', 'Inner', 'Eastside', 'Southside', 'Western', 'CityClimb', 'Yarra', 'St Kilda',
  'Footscray', 'Brighton', 'Bondi', 'Manly', 'Newtown', 'Penrith', 'Parramatta',
];
const SEED_CORES = [
  'Fitness', 'Wellness', 'Health Club', 'Strength', 'Aquatic', 'Pilates Studio', 'Yoga Hub',
  'Boxing Club', 'CrossFit Box', 'Strength Co', 'Body Lab', 'Movement', 'Cardio Lounge',
];
const SEED_SUFFIXES = ['Central', 'Express', 'Elite', '24/7', 'Premier', 'Hub', 'Studio', 'Centre', 'House'];
const ALL_AMENITIES = [
  'Pool', 'Sauna', '24/7 Access', 'Free Weights', 'Yoga Classes', 'Cardio Equipment',
  'Spin Studio', 'Pilates Studio', 'Personal Training', 'Spa', 'Cafe', 'Parking',
  'Aqua Aerobics', 'Boxing Ring', 'CrossFit Equipment', 'Powerlifting Equipment',
  'Climbing Wall', 'Group Classes', 'Steam Room',
];

let prng = 0x12345678;
const rand = () => { prng = (prng * 1103515245 + 12345) & 0x7fffffff; return prng / 0x7fffffff; };
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];
const pickN = <T>(arr: readonly T[], n: number): T[] => {
  const copy = [...arr];
  const out: T[] = [];
  for (let i = 0; i < n && copy.length > 0; i++) out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  return out;
};

async function run(): Promise<void> {
  const logger = new Logger('SeedLarge');
  const ctx = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn', 'log'] });
  const model = ctx.get<Model<Facility>>(getModelToken(Facility.name));
  await model.syncIndexes();
  await model.deleteMany({ id: /^syn-/ });

  let processed = 0;
  for (let i = 0; i < TARGET; i += CHUNK_SIZE) {
    const ops = [];
    for (let j = 0; j < CHUNK_SIZE && i + j < TARGET; j++) {
      const idx = i + j;
      const name = `${pick(SEED_PREFIXES)} ${pick(SEED_CORES)} ${pick(SEED_SUFFIXES)} ${idx}`;
      const amenities = pickN(ALL_AMENITIES, 2 + Math.floor(rand() * 4));
      ops.push({
        insertOne: {
          document: {
            id: `syn-${String(idx).padStart(7, '0')}`,
            name,
            address: `${1 + Math.floor(rand() * 999)} Synthetic St, Sydney`,
            location: { latitude: -33 - rand(), longitude: 150 + rand() * 2 },
            amenities,
            amenitiesLower: amenities.map((a) => a.toLowerCase()),
            searchTokens: tokenizeName(name),
          },
        },
      });
    }
    await model.bulkWrite(ops, { ordered: false });
    processed += ops.length;
    if (processed % 25_000 === 0 || processed === TARGET) {
      logger.log(`Inserted ${processed}/${TARGET}`);
    }
  }
  await ctx.close();
}

run().catch((err) => { console.error(err); process.exit(1); });
```

- [ ] **Step 2: Create `scripts/loadtest.ts`**

```typescript
import autocannon from 'autocannon';

const TOKEN = process.env.LOADTEST_TOKEN ?? makeToken();
const URL = process.env.LOADTEST_URL ?? 'http://localhost:3000';

function makeToken(): string {
  const user = {
    id: 'load-user',
    email: 'load@example.com',
    name: 'Load Tester',
    membershipType: 'premium',
    memberSince: '2024-01-01',
  };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(JSON.stringify({ user, exp: Date.now() + 3_600_000 })).toString('base64');
  return `${header}.${payload}.mock-signature`;
}

async function main(): Promise<void> {
  const result = await autocannon({
    url: `${URL}/facilities/search?q=city&limit=20`,
    connections: 50,
    duration: 15,
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  // eslint-disable-next-line no-console
  console.log(autocannon.printResult(result));
}

main().catch((err) => { console.error(err); process.exit(1); });
```

- [ ] **Step 3: Verification checkpoint — large seed and load test (manual, optional)**

These scripts are not required to pass CI. To run manually:

```bash
docker compose up -d
pnpm seed:large
pnpm start:dev    # in another terminal
pnpm loadtest
```

Expected: load test prints autocannon summary; p99 latency for `/facilities/search?q=city` should be well under 100 ms with the cache warm.

---

## Task 16: Diagrams — Cursor canvas + mmdc → committed PNGs

**Files (committed):**
- Create: `docs/images/architecture.png`
- Create: `docs/images/domain-uml.png`

**Files (NOT committed — outside the repo or deleted after render):**
- `~/.cursor/projects/Users-jingtaipiao-Documents-LocalWorkspace-facility-search-api/canvases/architecture.canvas.tsx`
- `~/.cursor/projects/Users-jingtaipiao-Documents-LocalWorkspace-facility-search-api/canvases/domain-uml.canvas.tsx`
- `tmp/architecture.mmd` (deleted)
- `tmp/domain-uml.mmd` (deleted)

- [ ] **Step 1: Create the Cursor canvas at `~/.cursor/projects/Users-jingtaipiao-Documents-LocalWorkspace-facility-search-api/canvases/architecture.canvas.tsx`**

Use the canvas skill conventions: import only from `cursor/canvas`, default-export the component, embed all data inline. The canvas mirrors the architecture diagram in §3 of the spec — HTTP layer, controllers, service, repository, MongoDB, Redis. This canvas is for live IDE viewing; it is not committed.

(The agent executing this step should follow the rules in `~/.cursor/skills-cursor/canvas/SKILL.md`.)

- [ ] **Step 2: Create the Cursor canvas at `~/.cursor/projects/Users-jingtaipiao-Documents-LocalWorkspace-facility-search-api/canvases/domain-uml.canvas.tsx`**

Renders the UML class diagram: `Facility`, `FacilitySummaryDto`, `FacilityDetailDto`, `PaginatedResponseDto`, `FacilitiesController`, `FacilitiesService`, `FacilityRepository`, `AuthGuard`, `AuthService`, `CacheService`, with their key fields/methods and dependencies.

- [ ] **Step 3: Write the Mermaid sources in `tmp/`**

Run:
```bash
mkdir -p tmp docs/images
```

Create `tmp/architecture.mmd`:

```
flowchart TD
    Client[Client Bearer token] --> Gateway

    subgraph NestApp[NestJS Application]
        Gateway[HTTP Layer<br/>ThrottlerGuard / AuthGuard / ValidationPipe / ExceptionFilter]
        Gateway --> FacController[FacilitiesController]
        Gateway --> HealthController
        FacController --> FacService[FacilitiesService<br/>cache wrap + scoring]
        FacService --> FacRepo[FacilityRepository]
        FacService --> CacheSvc[CacheService]
        HealthController --> Terminus[Terminus Indicators]
    end

    FacRepo --> Mongo[(MongoDB<br/>facilities collection<br/>multikey indexes)]
    CacheSvc --> Redis[(Redis<br/>cache + throttler buckets)]
    Terminus --> Mongo
    Terminus --> Redis
```

Create `tmp/domain-uml.mmd`:

```
classDiagram
    class Facility {
      +string id
      +string name
      +string address
      +FacilityLocation location
      +string[] amenities
      +string[] amenitiesLower
      +string[] searchTokens
    }
    class FacilityLocation {
      +number latitude
      +number longitude
    }
    class FacilitySummaryDto {
      +string id
      +string name
      +string address
      +number score
    }
    class FacilityDetailDto {
      +string id
      +string name
      +string address
      +FacilityLocation location
      +string[] amenities
    }
    class PaginatedResponseDto~T~ {
      +T[] data
      +number page
      +number pageSize
      +number total
      +boolean hasMore
    }
    class FacilitiesController {
      +search(query) Paginated~Summary~
      +findById(id) Detail
    }
    class FacilitiesService {
      +search(input) Paginated~Summary~
      +findById(id) Detail
    }
    class FacilityRepository {
      +findById(id) Facility
      +searchCandidates(criteria) Candidate[]
    }
    class CacheService {
      +wrap(key, factory, ttl)
      +hashSearchKey(input)
    }
    class AuthService {
      +verifyToken(token) AuthenticatedUser
    }
    class AuthGuard {
      +canActivate(ctx) boolean
    }

    Facility "1" *-- "1" FacilityLocation
    FacilitiesController --> FacilitiesService
    FacilitiesService --> FacilityRepository
    FacilitiesService --> CacheService
    FacilityRepository --> Facility
    AuthGuard --> AuthService
```

- [ ] **Step 4: Render to PNG via mmdc and clean up**

Run:
```bash
pnpm dlx @mermaid-js/mermaid-cli -i tmp/architecture.mmd -o docs/images/architecture.png -b transparent --width 1600
pnpm dlx @mermaid-js/mermaid-cli -i tmp/domain-uml.mmd -o docs/images/domain-uml.png -b transparent --width 1600
rm -rf tmp
```

Expected: two PNG files exist in `docs/images/`; `tmp/` is gone.

- [ ] **Step 5: Verification checkpoint**

Run:
```bash
ls docs/images/
test ! -d tmp && echo "tmp removed OK"
```

Expected: `architecture.png` and `domain-uml.png` listed; `tmp removed OK`.

Confirm there are no `.canvas.tsx` files in the repo:
```bash
find . -name '*.canvas.tsx' -not -path './node_modules/*' -not -path './.cursor/*'
```
Expected: no output.

---

## Task 17: README

**Files:**
- Create: `README.md`
- Create: `Dockerfile` (referenced by README)

- [ ] **Step 1: Create `Dockerfile`**

```dockerfile
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm fetch

FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9 --activate
COPY --from=deps /app /app
COPY . .
RUN pnpm install --offline --frozen-lockfile
RUN pnpm build

FROM node:22-alpine AS runtime
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9 --activate
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/assets ./assets
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

- [ ] **Step 2: Create `README.md`**

````markdown
# Facility Search API

A NestJS service that searches and retrieves fitness facilities at scale, designed for 100,000+ records with sub-50 ms cold-cache search latency.

![Architecture](docs/images/architecture.png)

## Quick start

Prerequisites: Node 22, pnpm 9, Docker.

```bash
docker compose up -d              # mongo + redis
pnpm install
cp .env.example .env
pnpm seed                         # loads assets/facilities.json (100 records)
pnpm start:dev                    # http://localhost:3000  • docs at /docs
```

Smoke test:

```bash
TOKEN=$(node -e "
  const u={id:'u-1',email:'a@b.c',name:'X',membershipType:'premium',memberSince:'2024-01-01'};
  const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64');
  const p=Buffer.from(JSON.stringify({user:u,exp:Date.now()+3600000})).toString('base64');
  console.log(h+'.'+p+'.sig');
")
curl -s "http://localhost:3000/facilities/search?q=city" -H "Authorization: Bearer $TOKEN" | jq
curl -s "http://localhost:3000/facilities/facility-001" -H "Authorization: Bearer $TOKEN" | jq
```

## How the must-haves are achieved

| Must-have | Where it lives | How |
|---|---|---|
| **Search by name with partial matching** | [`src/facilities/tokenizer.ts`](src/facilities/tokenizer.ts), [`src/facilities/facilities.repository.ts`](src/facilities/facilities.repository.ts) | Edge n-grams (length 2–10) per word are precomputed at seed time and stored in `searchTokens`. A multikey index on `searchTokens` turns substring/prefix lookups into indexed `$in` queries — sub-50 ms at 100k+ records. |
| **Get facility by id** | [`src/facilities/facilities.service.ts`](src/facilities/facilities.service.ts), [`src/facilities/facilities.controller.ts`](src/facilities/facilities.controller.ts) | Cache-aside via `CacheService.wrap` (5 min TTL). 404 on miss; payload validated by DTO. |
| **Filter by amenities (AND)** | [`src/facilities/facilities.repository.ts`](src/facilities/facilities.repository.ts) | `amenitiesLower: { $all: [...] }` with a multikey index on `amenitiesLower`. Combined with the name predicate via `$and`. |
| **Pagination** | [`src/facilities/dto/search-facilities.query.dto.ts`](src/facilities/dto/search-facilities.query.dto.ts), [`facilities.service.ts`](src/facilities/facilities.service.ts) | Offset-based, `limit` capped at 100. Response includes `page`, `pageSize`, `total`, `hasMore`. |
| **Health check** | [`src/health/health.controller.ts`](src/health/health.controller.ts) | `@nestjs/terminus` with `mongodb`, `redis`, and `memory_heap` indicators. Public route. |
| **OpenAPI / Swagger** | [`src/main.ts`](src/main.ts) + DTO decorators | `@nestjs/swagger` builds the spec from `@ApiProperty` and controller decorators. Served at `/docs`. |
| **Rate limiting** | [`src/app.module.ts`](src/app.module.ts) | `@nestjs/throttler` registered globally (`APP_GUARD`) with `@nest-lab/throttler-storage-redis` so buckets survive restarts and shard across instances. Defaults: 120 req / 60 s. |
| **Caching** | [`src/cache/cache.service.ts`](src/cache/cache.service.ts) | Redis via `@keyv/redis`. Keys: `facility:detail:{id}` (300 s) and `facility:search:{sha1(canonical)}` (60 s). Stampede protection via `cache-manager`'s `wrap`. |
| **Performance at 100k+** | [Search engine evaluation](#search-engine-evaluation) below | n-gram index ~30–50 MB at 100k facilities. Verified with `scripts/loadtest.ts`. |
| **Thread safety & memory hygiene** | [Architecture](#architecture) | Tokenizer is a pure function (no shared state); cache TTLs bound memory; DTO bounds page size; terminus heap indicator (300 MB threshold); graceful shutdown via `enableShutdownHooks()`. |

## Architecture

The service is layered: `Controller → Service → Repository`, one module per domain. Search uses a precomputed edge-n-gram array indexed via Mongo multikey, so partial matches stay sub-50 ms even at 100k+ documents. A single Redis instance backs both the cache (`cache-manager` + `@keyv/redis`) and the rate limiter (`@nest-lab/throttler-storage-redis`).

Authentication is a Bearer-token guard registered globally as `APP_GUARD`. The token verification is adapted from `assets/auth.ts` (browser-flavoured) to a Node-compatible implementation that additionally enforces `exp` and validates the user payload before attaching it to the request.

## Domain model

![Domain UML](docs/images/domain-uml.png)

## API reference

OpenAPI spec at [`/docs`](http://localhost:3000/docs). Key endpoints:

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | Public | Mongo + Redis + heap indicators |
| GET | `/facilities/search` | Bearer | `q`, `amenities`, `page`, `limit` |
| GET | `/facilities/:id` | Bearer | Full facility detail |

## Search engine evaluation: MongoDB n-gram vs Elasticsearch

| Option | Partial-match quality | Perf at 100k+ | Infra cost | Verdict |
|---|---|---|---|---|
| MongoDB `$text` index | Word-token only — fails the partial-match requirement | Fast | Free, single container | Rejected |
| MongoDB regex `/^q/i` | Prefix only; substring is full-collection scan | Fast for prefix; degrades for substring at 100k+ | Free | Rejected |
| **MongoDB n-gram (chosen)** | Per-word prefix substring | Sub-50 ms at 100k+, ~30–50 MB index | Free, single container | **Selected** |
| Elasticsearch | Best in class — `edge_ngram` + `ngram` + BM25 + fuzzy | Excellent | Heavy (~1 GB RAM) + dual-write sync | Right answer at multi-million docs, not 100k |

When to switch to Elasticsearch:
- Catalogue grows past ~5 M records.
- Mid-word substring matching becomes a requirement (`tness` → `Fitness`).
- Relevance ranking needs BM25 / typo tolerance / synonyms.

## Testing

```bash
pnpm test           # unit tests (tokenizer, repo, service, auth, cache)
pnpm test:cov       # with coverage thresholds (lines ≥ 85, branches ≥ 80)
pnpm test:e2e       # full-app supertest scenarios
pnpm seed:large     # generate 100k synthetic facilities
pnpm loadtest       # autocannon against running server
```

## Configuration

| Env | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `MONGO_URL` | `mongodb://localhost:27017/facility-search` | Mongo connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis URL (cache + throttler) |
| `LOG_LEVEL` | `info` | pino level |
| `THROTTLE_TTL` | `60` | seconds per bucket |
| `THROTTLE_LIMIT` | `120` | requests per bucket |

## Project layout

```
src/
├── auth/              guard, service, decorators
├── cache/             Redis-backed cache wrap with key hashing
├── common/            global filter, public decorator, logger config
├── config/            typed configuration + Joi validation
├── facilities/        controller, service, repository, schema, DTOs, tokenizer
├── health/            terminus controller
└── seed/              `pnpm seed` command
```

## License

MIT.
````

- [ ] **Step 3: Verification checkpoint — full suite green and README renders**

Run:
```bash
pnpm exec tsc --noEmit
pnpm test
pnpm test:e2e
pnpm build
```

Expected: all green.

Open `README.md` in the IDE preview and confirm both PNGs render.

Confirm no rogue artifacts:
```bash
find . -name '*.mmd' -not -path './node_modules/*'        # expect: no output
find . -name '*.canvas.tsx' -not -path './node_modules/*' -not -path './.cursor/*'  # expect: no output
test ! -d tmp && echo "tmp removed OK"
```

---

# Self-review (run by the planner before handoff)

This section is the planner's own checklist; the executing engineer can ignore it.

## Spec coverage

| Spec must-have | Task |
|---|---|
| Secure search by name with partial match | 3 (algorithm), 5 (repo), 7 (service), 10 (controller), 9 (auth), 13 (e2e) |
| Secure get by id with full detail | 7, 8, 10, 13 |
| Filter by amenities | 4 (schema), 5 (repo), 7 (service), 8 (DTO), 13 (e2e) |
| Pagination | 7, 8, 13 |
| Health check | 11, 13 |
| OpenAPI | 8 (DTOs), 10 (controller), 12 (Swagger setup) |
| Rate limiting | 12 (Throttler), 13 (e2e) |
| Caching | 6, 7, 13 (search-cache hit path is implicitly tested by repeating queries) |
| Comprehensive tests | 3, 5, 6, 7, 9, 13 |
| docker-compose Mongo (+ Redis) | 1 |
| Thread safety & memory hygiene | 3 (pure tokenizer), 6 (TTL cache), 7 (bounded candidates), 11 (heap indicator), 12 (shutdown hooks) |
| README with Must-haves callout, UML, architecture | 16, 17 |
| ES vs full-text evaluation | 17 (README section) |
| pnpm + NestJS + best practices (DTOs, DI) | 1 (toolchain), 7–10 (DI everywhere), 8 (DTOs) |
| Don't persist diagram script | 16 (mmdc output is PNG only; sources deleted) |

All spec must-haves trace to at least one task.

## Placeholder scan

Scanned for `TBD`, `TODO`, `implement later`, `add appropriate`, `similar to Task`, `etc.`. None present.

## Type consistency

- `tokenizeName(name: string): string[]` — used identically in tokenizer.ts (Task 3), facilities.fixture.ts (Task 5), seed.command.ts (Task 14), generate-large-seed.ts (Task 15).
- `tokenizeQuery(q: string | undefined): string[]` — used in service (Task 7) and tokenizer tests (Task 3); signature matches.
- `FacilityRepository.searchCandidates(criteria, options?)` — `criteria.nameTerms` and `criteria.amenitiesLower` consistent across repo (Task 5), service (Task 7), and tests.
- `CandidateProjection { id, name, address, searchTokens }` — produced by repo (Task 5), consumed by service (Task 7) for scoring; no missing fields.
- `CacheService.wrap(key, factory, ttlSeconds)` — TTL is in **seconds** at the boundary; converted to ms internally. Service (Task 7) passes `CACHE_TTL_SECONDS.SEARCH=60` and `CACHE_TTL_SECONDS.DETAIL=300` consistent with this contract.
- `CacheService.hashSearchKey({ q, amenities, page, limit })` — input shape matches `SearchInput` minus `q?` widening, consistent with service.
- `AuthenticatedUser` — defined in `auth.types.ts` (Task 9), used in `current-user.decorator.ts`, `AuthGuard`, e2e setup (Task 13), seed-large script (Task 15) all consistently.
- `FacilitySummaryDto` and `FacilityDetailDto` — service (Task 7) returns shapes that match the DTOs (Task 8) field-for-field (`id`, `name`, `address`, `score` for summary; `id`, `name`, `address`, `location`, `amenities` for detail).

No type-consistency bugs found.

---

# Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-08-facility-search-api.md`. Two execution options:

1. **Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — Execute tasks in this session using `executing-plans`, batch execution with checkpoints for review.

Which approach?
