# Service Desk

CSC461 TypeScript IT Service Request Management Platform.

## Development

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to use the request
workspace. The interface supports request search, include/exclude filters,
sorting, workflow operations, and staff, requester, and category management.
Search, filters, and sorting are in-memory UI state; workflow data is stored as
a validated, versioned browser `localStorage` snapshot.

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
- `WorkflowProvider` exposes validated state and operation dispatch through
  `useWorkflow()` in client components.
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
preview. Confirmed imports are validated and written through the existing
storage adapter before replacing shared in-memory state.
