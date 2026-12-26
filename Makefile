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
	@if [ -f zensical.toml ]; then \
		uv run zensical build --strict; \
	else \
		echo "docs-build: zensical.toml not present yet (lands in Round 3); skipping."; \
	fi

docs-serve: build
	uv run zensical serve -a $(DOCS_HOST):$(DOCS_PORT)

check: lint typecheck test build

clean:
	pnpm run clean
	rm -rf site docs/javascripts/rack-renderer.js docs/javascripts/rack-renderer.js.map docs/javascripts/annotator.js docs/javascripts/annotator.js.map
