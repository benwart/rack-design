.PHONY: setup build test lint format typecheck docs-build docs-serve check clean

DOCS_HOST := 127.0.0.1
DOCS_PORT := 8004

setup:
	pnpm install
	uv sync

build:
	pnpm run build

test:
	pnpm run test

lint:
	pnpm run lint

format:
	pnpm run format

typecheck:
	pnpm run typecheck

docs-build: build
	uv run zensical build --strict

docs-serve: build
	uv run zensical serve --dev-addr $(DOCS_HOST):$(DOCS_PORT)

check: lint typecheck test build docs-build

clean:
	pnpm run clean
	rm -rf site docs/javascripts/rack-renderer.js docs/javascripts/rack-renderer.js.map docs/javascripts/annotator.js docs/javascripts/annotator.js.map
