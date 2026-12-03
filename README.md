# Mood Diary — Backend

[![CI](https://github.com/nganbuithii/mood-diary-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/nganbuithii/mood-diary-backend/actions/workflows/ci.yml)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![AWS Lambda](https://img.shields.io/badge/AWS-Lambda%20%7C%20SAM-FF9900?logo=amazonaws)

REST API for **Mood Diary**, a personal journaling app: one page per day, with a mood, a note, photos and a song.
Built as a learning project, with production practices: a modular monolith with hexagonal layering, database-enforced
invariants, secure cookie-based auth, and an AWS serverless deployment at about $0/month.

**Live app:** https://mood-diary-frontend.vercel.app · **API docs (Swagger):** https://mood-diary-backend-vdki.onrender.com/docs

## Highlights

- **Auth done properly.** httpOnly cookie JWT access tokens. Refresh tokens are stored as hashes, rotated on every use,
  with reuse detection that revokes the whole token family. Login has equal-cost branches against timing attacks.
  Password reset tokens are single-use and claimed atomically. Rate limiting is per user, falling back to per IP.
- **Invariants live in the database.** "One page per day" is a composite unique constraint, not a check-then-insert.
  Repositories map constraint violations to domain errors instead of leaking Prisma errors.
- **Ownership by construction.** Diary entries are addressed by `(userId from token, date)`, so one user can never reach
  another user's entry ([ADR-001](docs/architecture.md)).
- **Background jobs without a queue server.** Exactly-once email claiming (`UPDATE … WHERE sentAt IS NULL`), retries with
  bounded attempts, and a soft-delete purge that cleans up cloud storage before deleting rows.
- **Tested business rules.** 221 unit tests across 31 suites run with in-memory fakes, no database needed. CI also runs lint
  and every migration against a real Postgres.
- **Cloud migration in progress.** One Lambda (container image + Lambda Web Adapter) behind API Gateway, deployed with
  SAM. No VPC, no NAT, no always-on servers ([ADR-006](docs/architecture.md), [`infra/`](infra/)).

## Features

| Area | What it does |
|---|---|
| **Account** | Register, login, logout, refresh, change/forgot/reset password, avatar upload, JSON data export, account deletion (also removes the user's photos from storage) |
| **Diary** | Upsert today's page (mood, note, up to 3 photos, a song from the iTunes catalog), monthly calendar, cursor-paginated feed filtered by mood/month/favorite, favorites, soft delete with a 30-day purge |
| **Insights** | Monthly mood statistics compared with the previous month, writing streak, a "little memory" resurfacing an older page |
| **Letters to future self** | Sealed until a chosen delivery date (content never leaves the server before then), email when a letter arrives |
| **Reminders** | Opt-in daily check-in email at the user's local hour, time-zone aware, sent at most once per day |
| **Achievements** | Tiered badges and monthly badges, derived from entries, with levels that never drop |

## Architecture

### Code: modular monolith, layered only where it pays off

```
Presentation (controllers, DTOs, guards)
      ↓
Application (use cases)                          ← unit-tested with in-memory fakes
      ↓ ports (DI tokens)
Domain (entities, repository interfaces, errors)
      ↑ implements
Infrastructure (Prisma repositories, Cloudinary, SMTP, iTunes)
```

Modules with real business rules (`auth`, `diaries`, `letters`, `reminders`, `achievements`) use all four layers.
Simpler ones stay flat. CQRS libraries, microservices and event buses were considered and deliberately left out
([architecture §2](docs/architecture.md)).

### Deployment: AWS serverless (in progress)

```mermaid
flowchart LR
    U[Browser] --> V[Vercel<br/>Next.js]
    V -- "/api/*" --> G[API Gateway<br/>HTTP API]
    G --> L[Lambda<br/>NestJS container]
    L --> N[(Neon<br/>Postgres)]
    L --> C[Cloudinary]
    L --> M[SMTP]
    S[EventBridge<br/>Scheduler] -- "jobs (retry + SQS DLQ)" --> L
    P[SSM Parameter Store] -. secrets at deploy .-> L
```

Full diagram: [`infra/architecture.drawio`](infra/architecture.drawio) · Progress: [`infra/PLAN.md`](infra/PLAN.md)

### Serverless or three-tier?

Both, at different levels. **Logically** the app is three-tier: presentation, application and data are separate.
**Physically** each tier runs on a managed service instead of servers you operate:

| Tier | Production (serverless) | SAA lab (classic three-tier) |
|---|---|---|
| Presentation | Vercel | ALB in public subnets |
| Application | API Gateway + Lambda | EC2 Auto Scaling Group in private subnets |
| Data | Neon Postgres | RDS Multi-AZ in private subnets |
| Cost | About $0/month | About $60+/month, so it is built for a study session and torn down the same day |

The classic VPC/ALB/ASG/RDS version is a lab for the AWS Solutions Architect exam, used to compare cost and
availability. It is not how the app is served. The four layers under `src/modules/*` (presentation, application, domain,
infrastructure) are code organization and do not depend on where the app runs. Until the AWS cutover, the API runs as a
single service on Render.

| AWS DVA-C02 domain | Applied in this project |
|---|---|
| Development | Lambda (container image, Web Adapter), API Gateway HTTP API, EventBridge Scheduler + SQS DLQ, DynamoDB TTL counters* |
| Security | SSM Parameter Store for secrets, least-privilege roles, IAM-authorized internal route, GitHub OIDC (no long-lived keys)* |
| Deployment | SAM / CloudFormation, ECR, CI/CD on merge to `main`* |
| Troubleshooting & Optimization | CloudWatch Logs retention, X-Ray and alarms*, cost-driven design (no VPC/NAT) |

\* planned, tracked in [`infra/PLAN.md`](infra/PLAN.md)

## Tech Stack

| | |
|---|---|
| **Runtime** | Node.js, TypeScript (strict), NestJS 11 |
| **Data** | PostgreSQL 16, Prisma 6 |
| **Auth & security** | argon2, JWT in httpOnly cookies, `@nestjs/throttler`, Zod-validated env |
| **Integrations** | Cloudinary (images), Nodemailer/SMTP (email), iTunes Search API (songs) |
| **Jobs** | `@nestjs/schedule` locally; EventBridge Scheduler on AWS |
| **Quality** | Jest, ESLint (flat config), Prettier, GitHub Actions |
| **Infra** | Docker, AWS SAM, Lambda Web Adapter |

## Project Structure

```
src/
├── modules/
│   ├── auth/          # register, login, refresh rotation, password flows
│   ├── users/         # avatar, export, account deletion
│   ├── diaries/       # entries, feed, stats, streak, memories, purge job
│   ├── letters/       # sealed letters + delivery emails
│   ├── reminders/     # daily check-in emails
│   ├── achievements/  # badges
│   ├── songs/         # iTunes catalog adapter
│   └── mail/          # MailSender port + SMTP adapter
├── config/            # Zod env schema, Swagger
├── prisma/            # PrismaService
└── shared/
prisma/                # schema + migrations
infra/                 # AWS SAM template, plan, diagram
docs/architecture.md   # architecture, schema notes, ADRs
```

Each feature module follows `domain/ · application/ · infrastructure/ · presentation/`.

## Getting Started

**Prerequisites:** Docker Desktop. Node.js and pnpm are only needed to run commands outside Docker.

```bash
cp .env.example .env        # fill in JWT_ACCESS_SECRET (32+ chars) and Cloudinary credentials
docker compose up -d        # Postgres + API (hot reload, migrations applied on start) + Adminer
```

| Service | URL |
|---|---|
| API | http://localhost:3001 |
| Swagger UI | http://localhost:3001/docs |
| Adminer | http://localhost:8080 |

Every variable is validated at startup by [`src/config/env.schema.ts`](src/config/env.schema.ts). The app refuses to start
on a missing secret, or on a `localhost` frontend URL when `NODE_ENV=production`.

## Testing

```bash
pnpm test     # unit tests (no database needed)
pnpm lint
```

Business rules are tested through use cases with in-memory fakes: hashing, duplicate email, token rotation and reuse
detection, single-use reset tokens, streak and achievement rules, letter sealing, reminder scheduling. CI applies all
migrations to a fresh Postgres on every PR.

## Engineering Decisions

Recorded as ADRs in [`docs/architecture.md`](docs/architecture.md):

| ADR | Decision |
|---|---|
| 001 | Diary entries are addressed by date, not id: matches the domain and makes ownership structural |
| 002 | Deleting an entry is a soft delete, purged after 30 days (storage first, then rows) |
| 003 | Letters stay sealed server-side; delivery emails are claimed exactly once |
| 004 | Daily reminders are time-zone aware, catch up after downtime and never send twice in a day |
| 005 | Achievements are derived from data; only the high-water mark is stored, so a level never drops |
| 006 | AWS serverless with Postgres kept: the about-$0 option that does not require rewriting the data layer |

## Roadmap

- [x] Auth, diary, insights, letters, reminders, achievements, account management
- [x] Security pass: per-user rate limiting, atomic reset tokens, refresh-token reuse detection
- [ ] AWS migration: Lambda deploy → EventBridge jobs → DynamoDB rate-limit store → CI/CD with OIDC → observability
- [ ] Integration tests against real Postgres for constraint- and transaction-dependent behavior
