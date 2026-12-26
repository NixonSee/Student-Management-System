# Lecturer mark submission — database integration

This module uses the existing shared login, verified lecturer session and PostgreSQL schema. No login, password, role, migration or seed changes are needed for this update.

## Data ownership

- Member A maintains students and their profiles.
- Member B maintains course offerings, lecturer assignments and student enrolments (confirm the assignment ownership with the team).
- Member D reads assigned courses and their enrolled students, creates assessments, edits/deletes unmarked drafts, stores marks, submits and releases assessment marks.
- Member C consumes the agreed released marks, calculates overall results and controls result publication.

The lecturer workspace reads only courses assigned to the active lecturer account through CourseLecturers. All assessment and mark writes are authorized independently within the existing service. No final grades or student result slips are generated here.

## Implementation

- Server components fetch the authenticated workspace once per request.
- Only the required page props are passed to the UI. The sidebar, course list, overview, assessments, submission progress and roster derive from persisted records.
- Server actions recheck the user's role and ownership, validate the input and call the existing transactional Prisma service. Successful writes invalidate the lecturer layout and pages.
- Draft changes are persisted only after Save draft or Submit marks. Unsaved inputs are local to the current page; save before navigating away. Submitted marks are locked, and release operates on the persisted scores.
- Existing seed fixtures and unit-test data are not used as a fallback by the lecturer UI. They remain available for isolated development and testing. Seeded records already stored in a development database will still be listed as database records until deliberately retired by the team.

## Assessment management

- From My Courses, open an assigned course and use the pencil or trash action beside Enter marks.
- Only drafts without any recorded score (including zero) can be edited or deleted. Blank/null mark placeholders do not count as recorded scores. Submitted and released assessments are locked.
- Edit preserves the assessment ID; the total weight is recalculated excluding the assessment being edited. Delete requires confirmation and removes only the chosen assessment and any of its empty mark placeholders, in a single transaction.
- The server rechecks role, course assignment, status, recorded marks and weight rules. No migration or existing data reset is required.
- Test with a new unused draft: edit its name and weight, reject an excessive weight, cancel deletion, confirm deletion, then refresh and check the database. Verify a draft with a saved zero and all submitted/released assessments are locked.

## Local acceptance checklist

1. Confirm the feature branch, PostgreSQL service, private .env, shared schema migration and existing lecturer account.
2. Run npm run lint and npm run build. Then run npm run dev.
3. Sign in as a lecturer. Confirm only the courses assigned to that account are shown; compare course and roster data to pgAdmin.
4. Open a draft assessment in the local development database. Save a valid score; refresh and verify persistence. Check zero marks, invalid values and incomplete submission.
5. In a development assessment only, fill the roster, submit and verify the form becomes locked. Release marks and check the database status.
6. Verify overview totals and submission status after each action.
7. Sign in as student or admin; directly visit a lecturer route and verify the account is redirected to its role page. As a lecturer, verify unknown or unassigned course URLs are unavailable.

Do not seed or reset a real/shared database. Do not publish login credentials or .env.
