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
