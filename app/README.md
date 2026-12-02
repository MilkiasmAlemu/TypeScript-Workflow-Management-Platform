# Service Desk

A TypeScript IT Service Request Management Platform for CSC461. Features
include request lifecycle and assignment management, activity history,
searchable and filterable table and Kanban views, saved views, staff/requester
and category management, analytics, appearance preferences, and validated
backup and restoration.

**Technology:** Next.js 16, React 19, TypeScript, Tailwind CSS 4,
Lucide icons, optional PostgreSQL, and Playwright acceptance tests.

**Published source:** [final-submission branch](https://github.com/MilkiasmAlemu/TypeScript-Workflow-Management-Platform/tree/final-submission).

## Requirements

- Node.js 20.9 or later and npm.
- PostgreSQL 16 only for database mode and database integration tests.

## Quick start: browser-only mode

From this directory, install the locked dependencies and start the app on
loopback:

```sh
npm ci
APP_STORAGE_MODE=browser npm run dev -- --hostname 127.0.0.1
```

Open <http://127.0.0.1:3000>. Browser mode stores workspace data in this
browser's localStorage and does not require PostgreSQL. In Windows
PowerShell, run `$env:APP_STORAGE_MODE="browser"; npm run dev -- --hostname 127.0.0.1`.

## Optional PostgreSQL mode

Copy `.env.example` to `.env.local`, configure the local PostgreSQL connection,
and keep `.env.local` private. Create the database and role named in that file,
or adjust its values to match your local setup. From this directory:

```sh
cp .env.example .env.local
npm run db:migrate
npm run db:seed
npm run dev -- --hostname 127.0.0.1
```

Seeding is optional and only works on an empty workspace; it inserts synthetic
demonstration data. Migrations do not drop or replace populated tables. When
`APP_STORAGE_MODE` is omitted, the app selects database mode when the required
PostgreSQL connection settings are present and browser mode otherwise.
Database failures do not silently switch modes.

The app has no authentication and is intended for loopback-only local use.
Do not expose it on a public network.

## Production preview

```sh
npm run build
npm run start -- --hostname 127.0.0.1
```

Set `APP_STORAGE_MODE=browser` before starting if PostgreSQL is not configured.

## Tests

```sh
npm run typecheck
npm run lint
npm test
npm run test:db
npm run test:e2e
```

Database integration tests require PostgreSQL connection settings. The
Playwright suite also requires loopback PostgreSQL and a Playwright Chromium
browser; it creates a uniquely named disposable schema and uses separate
loopback ports and isolated browser contexts. It does not seed or replace the
normal `public` workspace. Install the browser once if needed:

```sh
npx playwright install chromium
```

## Source layout

- `src/app/` — Next.js pages, layout, styling, and API routes.
- `src/components/` — request views, dialogs, controls, workflow provider.
- `src/hooks/` — workflow React hook.
- `src/lib/` — domain rules, validation, storage, PostgreSQL, API, analytics,
  backup, search, and saved-view logic.
- `src/types/`, `src/data/` — domain types and synthetic fixtures.
- `migrations/`, `scripts/` — database schema changes, migration and seed
  commands, and isolated E2E database setup.
- `tests/`, `e2e/` — unit and database integration tests, plus browser
  acceptance tests.

PostgreSQL and browser storage are separate modes and do not synchronize
automatically. Data can be transferred using the validated backup workflow.
Saved views and appearance preferences are browser-local. The application does
not include authentication, remote deployment, drag-and-drop Kanban, or
synchronized saved views.

## Known acceptance-test issues

The latest recorded Playwright run passed 13 of 17 tests. Four failures remain
documented in the development archive and are not represented as passing:

- The requests table can overflow horizontally at a 390px viewport.
- An open filter popover can block the Reset control.
- Restoring a backup with invalid relationships returns HTTP 500.
- An open dialog can block the stale-revision “Reload workspace” action.

These are pending corrections and require manual review after visual
refinements.

## Development disclosure

AI tools assisted with implementation and testing during development. Review
and understand the submitted code and follow the course's disclosure
requirements; this README does not claim independent implementation or mastery.

See [REFERENCES.md](./REFERENCES.md) for libraries, licenses, and design
attribution.
