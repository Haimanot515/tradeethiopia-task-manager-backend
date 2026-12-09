# Contributing

## Setup
```bash
nvm use                      # Node version from .nvmrc
npm ci
cp .env.example .env         # then fill in values
docker compose up -d
npm run start:dev
``` 

## Workflow 
- Branch from `main`: `feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`.
- Use [Conventional Commits](https://www.conventionalcommits.org): `feat: add subtask endpoint`, `fix: reset reminder on deadline change`.
- Open a pull request; CI (build + tests) must pass.

## Code standards
- DTOs with `class-validator` for every input; never trust the request body.
- Every task/category query filters by the authenticated user's id.
- No secrets in code; add new variables to `.env.example` and `env.validation.ts`.
- Add or update unit tests for service logic you change (`*.spec.ts` next to the service).

## Project layout
```
src/
  common/          decorators, guards, enums, utils
  configuration/   config + Joi env validation
  database/        Mongoose schemas
  infrastructure/  SMTP email + templates
  modules/
    auth/          register, OTP login, reset, sessions
    core/          user, category, task (+ subtasks, date views), dashboard
    misc/          reminder scheduler, notification, audit-log
```
