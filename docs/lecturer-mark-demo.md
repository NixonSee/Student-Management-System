# Lecturer portal — Approved dashboard UI

Member D owns the lecturer mark submission prototype. These files extend the
existing lecturer routes only and refine the reusable shared theme. The original My Courses URL and mark workflow still work.

## Routes

- `/lecturer/marks/overview`: compact cards, course completion chart, assessment status donut and outstanding assessment actions
- `/lecturer/marks`: assigned course offerings with search and semester filter
- `/lecturer/marks/assessments`: all assigned assessments with course and status filters
- `/lecturer/marks/submissions`: saved mark completion and submission queue
- `/lecturer/marks/[courseId]`: assessment list and assessment creation
- `/lecturer/marks/[courseId]/[assessmentId]`: mark entry and status workflow

## Navigation checks

- At desktop width, use the borderless hamburger at the far-left of the adjacent main header to collapse to an icon rail; click again to expand.
- Navigate between the four main items and check active indicators. The collapsed state persists during navigation within the lecturer layout.
- Expand and collapse Assigned Courses.
- At mobile width, the sidebar starts closed. Open it using the hamburger and select a menu item to close it.

## Demonstrate

1. Open `/lecturer/marks` and manage Development and Operations.
2. Open Assignment 1. It has 30 valid scores and 2 missing scores.
3. Select Missing saved marks only to locate the two remaining students.
4. Enter 101 in either row: the score is invalid (maximum 100).
5. Correct it to 0, leave the other blank, and Save draft.
6. Enter a valid mark with up to two decimal places for the remaining student.
7. Submit marks and confirm. The table is read-only and status is Submitted.
8. Release marks and confirm. The status is Released, with marks unchanged.
9. Return to the assessment list: saved mark count and status are updated.

The Missing saved marks filter uses the last saved state so rows do not disappear
while the lecturer is typing. Turn it off to view the entire roster.
The released quiz in Software Engineering is another read-only example.

## Automated checks

From the repository root:

```powershell
node --import tsx --test tests/lecturer/assessment-validation.test.ts tests/lecturer/mark-workflow.test.ts tests/lecturer/portal-summary.test.ts
npm run lint
npm run build
```

## Scope

All students, enrolments and marks are synthetic fixtures. The provider retains
saved data and unsaved edits during navigation but refresh resets everything.
No PostgreSQL writes, genuine authentication, authorization, or student result
publication have been implemented yet. Release changes only session state.
Only the assigned course's roster may supply marks in the demo logic.
When the team integrates the agreed Prisma schema, identity/assignment must be
verified server-side, mark edits and status transitions must be validated
against current persistent data, and mark upserts/submission must be atomic.
The weighted mark is an assessment contribution, not a final published result.
Member D creates assessments, records and validates marks, saves drafts, submits
and releases according to the agreed workflow. Member C owns retrieving eligible
submitted/released marks, calculating overall course results, final grades,
student performance views, result slips and student-specific access. The
Overview charts describe the completeness and status of marking, not student
academic achievement.
