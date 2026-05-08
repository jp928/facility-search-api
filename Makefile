# Makefile — local dev workflow.
#
# Run `make` (or `make help`) for the list of targets. The Node.js process
# runs on the host (`pnpm run dev`); only datastores live in Docker.

PNPM    := pnpm
COMPOSE := docker compose
SERVICES := mongo redis

.DEFAULT_GOAL := help

help: ## Show this help (default target).
	@awk 'BEGIN {FS = ":.*?## "; printf "Targets:\n"} /^[-a-zA-Z0-9_]+:.*?## / { printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

dev: env install up seed ## Bring the full stack up and run the API in watch mode.
	$(PNPM) run dev

up: ## Start MongoDB and Redis containers; block until healthy.
	$(COMPOSE) up -d --wait $(SERVICES)

down: ## Stop the containers (volumes preserved, seeded data kept).
	$(COMPOSE) down

seed: up ## Run pnpm seed against the running MongoDB container.
	$(PNPM) seed

test: ## Run the unit-test suite.
	$(PNPM) test

test-e2e: ## Run the e2e suite (needs elevated perms for mongodb-memory-server).
	$(PNPM) test:e2e

lint: ## Run eslint with auto-fix.
	$(PNPM) lint

clean: ## Remove build/test caches: dist, coverage, tmp, *.tsbuildinfo.
	@rm -rf dist coverage tmp
	@find . -maxdepth 1 -name '*.tsbuildinfo' -delete
	@echo "cleaned: dist coverage tmp *.tsbuildinfo"

env: .env ## Create .env from .env.example if missing (never overwrites).

.env:
	@cp .env.example .env
	@echo "created .env from .env.example"

install: node_modules/.install-stamp ## Install pnpm dependencies (only when lockfile changes).

node_modules/.install-stamp: pnpm-lock.yaml package.json
	$(PNPM) install --prefer-offline
	@mkdir -p node_modules
	@touch node_modules/.install-stamp

.PHONY: help dev up down seed test test-e2e lint clean env install
