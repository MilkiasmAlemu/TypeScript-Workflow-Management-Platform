# Service Desk

CSC461 TypeScript IT Service Request Management Platform.

## Prerequisites and installation

- Node.js 20.9 or later and npm.
- PostgreSQL 16 for database mode and PostgreSQL integration tests. PostgreSQL
  is not required for browser-only mode.

Run npm commands from `app/`. Install the lockfile-pinned dependencies with:

```sh
npm ci
```

## Browser-only development

Browser mode uses this browser's `localStorage` and needs no PostgreSQL
credentials:

```sh
APP_STORAGE_MODE=browser npm run dev -- --hostname 127.0.0.1
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). In Windows PowerShell,
set the variable for this command with
`$env:APP_STORAGE_MODE="browser"; npm run dev -- --hostname 127.0.0.1`.

## PostgreSQL development

Copy `.env.example` to `.env.local` and replace its placeholder password with
the local PostgreSQL role password. From `app/`, on macOS/Linux:

```sh
cp .env.example .env.local
```

Keep `.env.local` private; Git ignores it. The example selects database mode
and uses `127.0.0.1:5432`. Configure the database and role named there, or
change the values to match your local setup.

Apply the versioned schema migrations:

```sh
npm run db:migrate
```

Migrations run transactionally and never drop or replace populated tables.

Optionally populate a genuinely empty workspace with synthetic demonstration
data:

```sh
npm run db:seed
```

The seed command refuses to overwrite a populated workspace. Start Next.js on
loopback:

```sh
npm run dev -- --hostname 127.0.0.1
```

When `APP_STORAGE_MODE` is omitted, the app selects database mode if
`PGHOST`, `PGDATABASE`, and `PGUSER` are configured; otherwise it selects
browser mode. Explicit database mode never falls back to localStorage on a
database error.

## Production preview

Build and run the production server on loopback:

```sh
npm run build
npm run start -- --hostname 127.0.0.1
```

Set `APP_STORAGE_MODE=browser` when previewing without PostgreSQL. The
unauthenticated API is intended for local development only; never bind it to a
public network.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run test:db
npm run build
```

`npm run test:db` requires PostgreSQL connection settings. Integration tests
create a uniquely named temporary schema and do not truncate the normal
`public` schema.

## Features

The app supports request creation and editing; controlled status transitions,
completion, reopening, assignment ordering, progress notes, archiving, and
activity history; staff, requester, and category management; search,
include/exclude filters, sorting, Table and Board views; inline title, urgency,
and status editing; analytics; and versioned backup export and validated
restoration.

Saved views and light/dark/system appearance preferences are stored locally
per browser and are not part of PostgreSQL records or backups. The application
does not include authentication, remote deployment, drag-and-drop Kanban, or
synchronized saved views.

## Architecture

- `src/app/` — Next.js App Router page and HTTP API route handlers.
- `src/components/` — workflow provider, forms, panels, and views.
- `src/hooks/` — React workflow hook.
- `src/lib/` — domain operations and validation, analytics, backup, API client,
  browser storage adapter, and PostgreSQL repository.
- `src/types/` — strict domain types.
- `src/data/` — synthetic fixture data.
- `migrations/` and `scripts/` — versioned SQL migrations and guarded seed.
- `tests/` — unit tests and isolated PostgreSQL integration tests.

PostgreSQL mode uses the server API as its authoritative source; browser mode
uses the versioned localStorage snapshot. The modes do not synchronize
automatically. To transfer data, export a backup in one mode, select it in the
other mode, review the validated preview, and confirm restoration.

Database mode exposes `GET /api/workspace`, `POST /api/operations`,
`GET /api/backup`, and `POST /api/backup/restore`. Mutations include
`expectedRevision`; a stale revision returns HTTP 409 and requires an explicit
workspace reload before retrying.

The analytics dashboard excludes archived requests from operational counts
and includes them in historical analytics. Historical periods use local
calendar boundaries. Within a period, each request is counted once for
completion and its latest qualifying completion event is used for elapsed
resolution time. Completion trend buckets count each request once per interval.
Missing timestamps are not inferred. Workload counts are assignment counts,
not staff performance or hours worked.

See [`REFERENCES.md`](./REFERENCES.md) for external packages, licenses, and
design inspiration.
