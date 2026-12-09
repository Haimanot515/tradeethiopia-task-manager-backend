.PHONY: dev build start test test-e2e lint lint-fix up down logs migrate migrate-down migrate-status

dev:
	npm run start:dev

build:
	npm run build

start:
	npm run start:prod

test:
	npm run test

test-e2e:
	npm run test:e2e

lint:
	npm run lint

lint-fix:
	npm run lint -- --fix

up:
	docker compose up -d

down:
	docker compose down

logs:
	docker compose logs -f

migrate:
	npx migrate-mongo up

migrate-down:
	npx migrate-mongo down

migrate-status:
	npx migrate-mongo status
