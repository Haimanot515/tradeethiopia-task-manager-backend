# TradeEthiopia Smart Task Manager - Backend API

REST API for a personal productivity app: secure accounts with email OTP, task management,
dashboard and date views, and automated email deadline reminders.

**Stack:** Node.js, NestJS (Express), MongoDB (Mongoose), SMTP (Nodemailer), JWT, Swagger.

| | URL |
|---|---|
| Live application | _add Vercel URL_ |
| Backend API | _add API URL_ |
| API docs | `<API URL>/docs` |
| Frontend repository | _add link_ |

## Features
- Register (duplicate emails rejected), login with email OTP, forgot/reset password, logout
- OTP: hashed, 5-minute expiry, single-use, attempt limit, resend cooldown
- Tasks: create, view, edit, delete, complete; priority, status, deadline, category, subtasks
- Categories: create, rename, delete (tasks become uncategorised)
- Search by title, filter by status/category/priority, sort by deadline/priority, pagination
- Dashboard: total, pending, in progress, completed, overdue, completion %
- Week (Mon-Sun), year and specific-date views, based on **deadline**
- Reminder emails for incomplete tasks due within 24 hours, once per deadline
- Bonus: profile/notification settings, in-app notifications, audit log

## Time zone
All date logic uses **Africa/Addis_Ababa (UTC+03:00)**, set by `APP_UTC_OFFSET_MINUTES=180`.
Responses include a `timeZone` field.

## Local setup
```bash
nvm use
npm ci
cp .env.example .env
docker compose up -d     # MongoDB + fake SMTP inbox
npm run start:dev
```
- API: http://localhost:4000/api
- Swagger: http://localhost:4000/docs
- Mailpit inbox (OTP and reminder emails): http://localhost:8025

Run everything in containers: `docker compose --profile full up -d --build`.

## Environment variables
See [`.env.example`](.env.example). Secrets (JWT secret, SMTP credentials, DB URI) must never be committed.

## Database
MongoDB via Mongoose. Collections: users, tasks (embedded subtasks), categories, otps, sessions,
notifications, audit logs. Local: Docker (`docker compose up -d`). Production: MongoDB Atlas (set `MONGODB_URI`).

## Email
Any SMTP provider works (Gmail app password, Brevo, Mailtrap, Resend SMTP...). Set `SMTP_*` and `MAIL_FROM`.
For local testing use Mailpit (included in `docker-compose.yml`).

## Reminder scheduler
A server-side timer runs every `REMINDER_INTERVAL_SECONDS` (default 300) and emails owners of incomplete
tasks due within `REMINDER_WINDOW_HOURS` (24). Completed and overdue tasks are skipped, only one reminder is
sent per deadline, and the flag resets when the deadline changes. It runs without any logged-in user, as long
as the backend is running.

**Testing quickly:** set `REMINDER_INTERVAL_SECONDS=10`, create a task due in a few hours, and watch the email
arrive in Mailpit (or your real inbox).

## Tests
```bash
npm test
```

## Deployment
1. **Database:** create a free MongoDB Atlas cluster; allow network access; copy the connection string.
2. **Backend (Render / Railway / Fly.io):** deploy this repo as a Node service or with the `Dockerfile`.
   Build `npm ci && npm run build`, start `node dist/main.js`. Set all env vars, including
   `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`, `FRONTEND_URL=<Vercel URL>`, `SWAGGER_USER/PASSWORD`.
   Use an always-on instance (free tiers that sleep will pause the scheduler).
3. **Frontend (Vercel):** set `NEXT_PUBLIC_API_URL=<API URL>/api`.

## Known limitations
- _List anything unfinished here (the exam asks you to document it)._
- Scheduler is in-process: run a single backend instance, or reminders may be sent by each one.

## Screenshots / demo
_Add screenshots or a link to a short demo recording._

## Tech stack

| Area | Technology |
| --- | --- |
| Language and runtime | TypeScript on Node.js |
| Framework | NestJS 11 (modular controllers, services, DTOs, guards) |
| Database | MongoDB Atlas with Mongoose (`@nestjs/mongoose`) |
| Authentication | JWT access and refresh tokens (`@nestjs/jwt`, Passport), sessions, email OTP for register, login and password change |
| Email | SMTP delivery (Brevo) for verification codes and deadline reminders |
| Background work | `@nestjs/schedule` for task and subtask reminders, recurring tasks |
| Events | `@nestjs/event-emitter` for the audit log and notification listeners |
| API docs | OpenAPI (Swagger) with bearer token authorization |
| Migrations | `migrate-mongo` |
| Testing | Jest (unit specs and e2e) |
| Code quality | oxlint, Prettier, EditorConfig, Husky git hooks with commit checks |
| CI and deployment | GitHub Actions, Docker and docker-compose, Render (`render.yaml`) |

### Modules

- **auth**: register, login with OTP, refresh, logout, password reset and change
- **core**: tasks (with subtasks, priorities, recurrence), task date views (day, week, month, year, board), categories, profile, dashboard
- **misc**: audit log (filters, summary, CSV export), notifications, reminders

<details>
<summary>Full dependency list</summary>

**Runtime**

- `@nestjs/common` ^11.2.12
- `@nestjs/config` ^4.0.4
- `@nestjs/core` ^11.2.12
- `@nestjs/event-emitter` ^3.1.0
- `@nestjs/jwt` ^11.0.2
- `@nestjs/mongoose` ^11.0.4
- `@nestjs/passport` ^11.0.5
- `@nestjs/platform-express` ^11.2.12
- `@nestjs/schedule` ^6.1.3
- `@nestjs/swagger` ^11.4.8
- `@nestjs/throttler` ^6.8.0
- `bcrypt` ^6.0.0
- `class-transformer` ^0.5.1
- `class-validator` ^0.15.1
- `express-basic-auth` ^1.2.1
- `helmet` ^9.0.0
- `joi` ^18.3.2
- `mongoose` ^9.13.3
- `nodemailer` ^10.6.5
- `passport` ^0.7.0
- `passport-jwt` ^4.0.1
- `reflect-metadata` ^0.2.2
- `rxjs` ^7.8.1

**Development**

- `@nestjs/cli` ^12.0.0
- `@nestjs/mau` ^0.2.6
- `@nestjs/schematics` ^12.0.0
- `@nestjs/testing` ^11.2.12
- `@types/bcrypt` ^6.0.0
- `@types/express` ^5.0.0
- `@types/jest` ^30.0.0
- `@types/node` ^24.0.0
- `@types/nodemailer` ^8.0.2
- `@types/passport-jwt` ^4.0.2
- `@types/supertest` ^7.0.0
- `dotenv` ^18.0.10
- `husky` ^9.1.7
- `jest` ^30.0.0
- `migrate-mongo` ^14.0.7
- `oxlint` ^1.58.0
- `oxlint-tsgolint` ^7.0.2001
- `prettier` ^3.4.2
- `source-map-support` ^0.5.21
- `supertest` ^7.0.0
- `ts-jest` ^29.4.0
- `ts-loader` ^9.5.2
- `ts-node` ^10.9.2
- `tsconfig-paths` ^4.2.0
- `typescript` ^6.0.2

</details>

## Docker

The backend is containerised with **Docker** and orchestrated locally with **Docker Compose**.

- `Dockerfile` builds the production image of the NestJS app.
- `docker-compose.yml` starts the application and its services together with one command, using the settings in `.env`.
- `.dockerignore` keeps `node_modules`, `dist` and secrets out of the image.

### Run with Docker Compose

```bash
cp .env.example .env        # then fill in your own values
docker compose up --build   # build the image and start everything
docker compose down         # stop and remove the containers
```

### Build and run the image on its own

```bash
docker build -t tradeethiopia-task-manager .
docker run --env-file .env -p 5000:5000 tradeethiopia-task-manager
```

The API is then available at `http://localhost:5000/api` (set `PORT` in `.env` to change the port).
