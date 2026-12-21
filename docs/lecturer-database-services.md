# Lecturer database service (Stage 5A)

This is the server-side foundation for Member D's lecturer module. It uses the shared Prisma schema merged into main without changing the migration, table structure, UI or other members' modules.

## Responsibilities

- `src/lib/db/prisma.ts`: shared lazy Prisma 7/PostgreSQL adapter and connection reuse.
- `src/lib/lecturer/server/index.ts`: Next.js server-only entry point.
- `src/lib/lecturer/server/service.ts`: authorized course/roster/assessment/mark queries, assessment creation, draft save, submit and release.
- `tests/lecturer/database-service.integration.test.ts`: opt-in PostgreSQL integration test with separate local test database.

The build script now automatically generates Prisma Client before Next.js compiles. No new package dependencies, lockfile changes or workflow edits are required. Generated client files stay ignored by Git.

## Authentication contract

The service receives a user ID from a **verified server session**, not from a request body, URL, client context or a hardcoded demo identity. On every read and mutation it verifies the account has role LECTURER, is ACTIVE, has an active lecturer profile and (for course-specific operations) an existing CourseLecturers assignment. The workspace returns only necessary DTO fields, not passwords, contact information or full account records.

No public API routes or server actions are added in this stage. The prototype remains on temporary data. After the team agrees on the shared authentication implementation, the server layout/actions must obtain the signed-in user ID and call the entry point. Every mutation must repeat session verification and convert expected service errors to safe user-facing messages. Seed accounts are intentionally disabled and have no usable passwords; do not enable them as a shortcut.

## Workflow

- Course weights may not exceed 100%; grade calculation remains Member C's responsibility.
- Draft saves preserve omitted persisted marks; explicit blanks clear draft marks. Scores must have no more than two decimal places, be non-negative and not exceed the assessment maximum.
- Submission requires one valid score for every enrolled student. It records the assigned lecturer and timestamp.
- Submitted/released marks cannot be edited through the service. Release uses persisted scores only, rechecks the roster and does not calculate or publish final results.
- All operations use serializable transactions. PostgreSQL write conflicts are retried up to three times. Further concurrent-write and roster-change testing is required on real PostgreSQL.

## Local verification

On `feature/lecturer-mark-submission` after the database PR is merged:

```powershell
npm run db:generate
npm run lint
npm run build
node --import tsx --test tests/lecturer/assessment-validation.test.ts tests/lecturer/mark-workflow.test.ts tests/lecturer/portal-summary.test.ts
```

For the opt-in integration test, create a separate empty local PostgreSQL database called `sms_test`, and apply the **same migration** to it. Do not migrate/reset the existing sms_db or use a shared/production database for this test. Privately configure its connection URL. The test validates the URL target and checks the actual database name before writing; it inserts random unique fixtures and removes only those fixtures at completion. No seed is required.

A convenient method: temporarily set `DATABASE_URL` in your PowerShell process to the local sms_test URL (do not change your existing .env), run `npx prisma migrate deploy --config prisma7.config.ts`, set `SMS_TEST_DATABASE_URL` to the same local URL, and run:

```powershell
node --import tsx --test tests/lecturer/database-service.integration.test.ts
```

Remove the temporary environment overrides afterward, or restore their previous values if present. Keep database credentials private. This test is skipped when SMS_TEST_DATABASE_URL is absent.

The integration test was run with the real Prisma PostgreSQL adapter against an isolated PGlite PostgreSQL-compatible database. Actual Windows PostgreSQL and browser end-to-end authentication/integration are still to be verified.
