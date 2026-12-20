# Shared database foundation â€” Member D

This is a shared contract for Members A, B, C and D. It translates
`SMS_Final_Database_Collection_FINAL_CHECKED.xlsx` into PostgreSQL and Prisma.
It adds all 9 approved physical tables and all 76 approved columns. No new
admin screens, roles, final-grade calculation or results UI are included.

## Ownership and integration

| Owner | Table(s) | Responsibility |
| --- | --- | --- |
| A | Student | Student account/profile and official academic details |
| B | Courses, Enrolments | Course offering registration and roster membership |
| C | Result | Calculate final grades and publish final course results |
| D | Assessments, Marks | Create assessments, validate and save drafts, submit/release marks |
| Shared | Users, Lecturers, CourseLecturers | Authentication, role/profile linkage, teaching assignments |

Lecturer courses must eventually be fetched via
`Users â†’ Lecturers â†’ CourseLecturers â†’ Courses`; the roster comes from
`Courses â†’ Enrolments â†’ Student`. Marks use **Enrolments.id**, not the display
student ID. `Assessments.submittedById` is a **Lecturers.id**; registration and
result publication reference **Users.id**.

Only Member C calculates the grade and outcome, and only from complete
RELEASED assessments whose required weights total exactly 100%. The grade
boundaries and pass threshold must be agreed separately.

## Design choices to confirm with the group

- Prisma models intentionally retain the exact workbook table names, including
  plural names and singular `Result`. Relation fields do not create extra
  physical columns.
- All internal IDs use strings; new Prisma-created rows use CUIDs. Date of
  birth uses PostgreSQL DATE; event timestamps use TIMESTAMPTZ(3). Password
  hashing and login are responsibilities of the shared authentication module.
- Gender is optional; its proposed values are MALE, FEMALE, OTHER and
  PREFER_NOT_TO_SAY because the workbook documents only MALE as an example.
- Foreign keys restrict deletion. Database constraints cover declared uniqueness,
  positive quantities and weights, nonnegative marks, normalized login emails,
  and assessment/result status metadata. The extra SQL CHECK constraints live
  in the migration, not in Prisma syntax; preserve them in future migrations.
- Cross-table checks (score â‰¤ maximum; matching course; assigned lecturer;
  enrolment eligibility; complete roster; course weight sums; grade calculation;
  role ownership; future birth date; email format and state transitions) still
  require validated, transactional server services. Prisma schema validity alone
  does not enforce these. Authentication is not yet implemented here.

## Safe local setup on Windows

1. Work on `feature/lecturer-mark-submission`. First run `git status` and
   `Get-Content prisma/schema.prisma`. Apply this patch only if the existing
   schema still contains just the generator and datasource and there are no
   migrations. If a teammate has added models or migrations, reconcile first.
2. Create a **new empty, local PostgreSQL database called sms_db** in pgAdmin.
   Never point these commands at another teammate's shared or production DB.
   Privately edit the ignored `.env` to point DATABASE_URL to this database.
   For example:
   `DATABASE_URL="postgresql://YOUR_USER:YOUR_PASSWORD@localhost:5432/sms_db?schema=public"`
   Replace placeholders only locally; URL-encode special password characters.
   Never commit or send your .env file.
3. From the repository folder, run:

```powershell
npx prisma validate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npx prisma generate --config prisma7.config.ts
$env:SMS_ALLOW_DEV_SEED = "1"
npx prisma db seed --config prisma7.config.ts
Remove-Item Env:SMS_ALLOW_DEV_SEED
npx prisma migrate status --config prisma7.config.ts
npx prisma studio --config prisma7.config.ts
```

Use the included initial migration. Do not run reset, db push,
or create a second initial migration. Do not run on a shared database without
team approval. Prisma Studio should be used locally; do not expose it publicly.
If a command errors, stop and resolve it rather than proceeding.

## Development data

The local-only seed uses the existing pg driver through Prisma's configured
seed command. It reads the current synthetic UI fixtures, so the lecturers'
screens and database start with the same examples. It is transactional and
does not overwrite existing mark values. A rerun may restore missing original
fixtures; do not use it as an ongoing synchronization tool.

| Table | Expected initial rows |
| --- | ---: |
| Users | 36 |
| Lecturers | 1 |
| Student | 34 |
| Courses | 3 |
| CourseLecturers | 3 |
| Enrolments | 96 |
| Assessments | 5 |
| Marks | 60 |
| Result | 0 |

Assignment 1 has 30 of 32 scores; the released Software Engineering quiz has
30 of 30. Other assessments start empty. These are synthetic records, not
university or student data. All seed accounts are DISABLED with randomly
generated, securely hashed unknown passwords; no login bypass is included.
No Result rows are seeded, leaving that workflow to Member C.

## Verification and next step

The migration SQL and repeated seed were tested on an isolated in-memory/file
PGlite PostgreSQL-compatible engine; actual local PostgreSQL still needs the
steps above. Prisma validate/generate, TypeScript, UI tests and production
build are checked separately. No dependency or deployment workflow changes
are included.

The UI is still prototype fixture-backed at this stage. Next integrate a
server-only Prisma client, real lecturer identity from the shared auth
contract, authorized course/roster queries, and transactional assessment/mark
mutations. Re-run database integration and end-to-end authorization tests.
Coordinate Prisma client generation during CI/Docker build when the app starts
importing the generated client. Do not claim the mock UI persists to PostgreSQL.

