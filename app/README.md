# Service Desk

CSC461 TypeScript IT Service Request Management Platform.

## Development

```bash
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) to use the request
workspace. The interface supports search, include/exclude filters, sorting,
workflow operations, analytics, backup, and directory management. Select
PostgreSQL API mode or browser `localStorage` mode with `APP_STORAGE_MODE`;
the active mode is shown in the workspace.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Foundation

- Next.js App Router with strict TypeScript.
- Pure request workflow and directory functions under `src/lib/`.
- Domain types and runtime data validation under `src/types/` and `src/lib/`.
- Synthetic fixture data in `src/data/sample-data.ts`.
- `WorkflowProvider` exposes validated asynchronous state and operations
  through `useWorkflow()` in client components. PostgreSQL mode treats server
  snapshots and revisions as authoritative; browser mode uses localStorage.
- `src/lib/storage.ts` reads and writes versioned localStorage snapshots.
- Focused Node test-runner tests using `tsx`.
- Tailwind CSS 4 and shadcn/ui using its Base UI components.
- Lucide React icons.
- `components.json` contains the shadcn/ui aliases and theme setup.

Parent categories are permanent canonical records; custom subcategories belong
to exactly one parent. Deactivating staff or requesters preserves existing
request references while preventing their use for new assignments or requests.
Assignees are ordered, with the first ID in `assigneeIds` representing primary
responsibility. Domain operations return new application data rather than
mutating the supplied state.
Request functions accept an optional clock and ID factory for deterministic
tests; production defaults use the current time and secure random UUIDs.
If a saved snapshot is malformed, unsupported, or invalid, the app reports the
problem and does not replace it with sample data. Browser persistence errors
are surfaced while in-memory state remains usable.

See [`REFERENCES.md`](./REFERENCES.md) for libraries, licenses, and design
inspiration.

## Analytics and backups

The Analytics view separates current operational counts (which exclude
archived requests) from historical counts (which include them). Historical
periods use the browser's local calendar. A request is counted once in a
selected period when it has at least one recorded transition to Completed in
that period; its latest qualifying completion is used for average elapsed
resolution time. A current completed request without a completion activity
can use its stored `completedAt`; missing timestamps are not inferred.
Completion trend buckets count each request once per interval, so a reopened
request completed in separate intervals can appear in more than one bucket.
Workload counts unresolved assigned requests and do not represent staff
performance or hours worked.

Settings & Backup exports a versioned JSON snapshot containing the complete
application data and validates an import before showing its replacement
preview. Confirmed imports replace the selected source transactionally in
database mode, or through the existing storage adapter in browser mode.

## Local PostgreSQL API

The local-only PostgreSQL backend uses the `pg` driver. Copy `.env.example` to
`.env.local` and fill in the local database credentials; `.env.local` is
ignored by Git. The default mode is PostgreSQL when `PGHOST`, `PGDATABASE`,
and `PGUSER` are configured; otherwise it is browser mode. Set
`APP_STORAGE_MODE=database` or `APP_STORAGE_MODE=browser` to explicitly select
a mode. An explicit database selection never falls back to browser storage on
connection failure. Never expose these unauthenticated development endpoints
to a public network.

From `app/`, apply the versioned schema migration with:

```sh
npm run db:migrate
```

Migrations are tracked in `workflow_schema_migrations`, run transactionally,
and fail on conflicting pre-existing tables rather than replacing them. The
initial migration creates the schema and permanent parent categories; it does
not seed or replace requests, people, subcategories, or activity history.

To add the synthetic sample dataset to an empty workspace:

```sh
npm run db:seed
```

The seed command refuses to run when application data already exists. For
database mode, apply migrations, optionally seed the empty workspace, and run
Next.js on loopback:

```sh
npm run db:migrate
npm run db:seed
npm run dev -- --hostname 127.0.0.1
```

For browser-only operation, PostgreSQL credentials are not required:

```sh
APP_STORAGE_MODE=browser npm run dev -- --hostname 127.0.0.1
```

In database mode, requests, analytics, and backups use the API and PostgreSQL;
application records are not read from or written to localStorage. Browser mode
continues to use the versioned localStorage snapshot. The modes do not
automatically synchronize. To explicitly transfer data between them, export a
backup from the source mode, choose it in the destination mode, review the
preview, and confirm restoration.

The backend exposes `GET /api/workspace`, `POST /api/operations`,
`GET /api/backup`, and `POST /api/backup/restore`. Mutations include the
workspace `expectedRevision`; a stale revision receives HTTP 409 and requires
an explicit workspace reload before retrying.

PostgreSQL integration tests create and drop a uniquely named temporary schema
in the configured local database:

```sh
npm run test:db
```

They require the same connection settings as the migration command and do not
truncate or modify the normal `public` schema.
