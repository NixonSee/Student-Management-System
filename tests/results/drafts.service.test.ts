import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDemo, students } from "../../scripts/results-demo-data";
import { Prisma, type PrismaClient, type Result } from "../../src/generated/prisma/client";
import { prepareReview } from "../../src/lib/results/review";
import { saveDrafts } from "../../src/lib/results/server/drafts";
import { publishResults } from "../../src/lib/results/server/publication";
import { createReadinessService } from "../../src/lib/results/server/service";

// In-memory Prisma stand-in. SQL locking and actual rollback require sms_test.
function mockOffering() {
  const data = buildDemo();
  const course = data.courses.find((row) => row.name === "Artificial Intelligence")!;
  const enrolments = data.enrolments.filter((row) => row.courseId === course.id).map((row, i) => ({
    ...row, student: { ...students[i], firstName: "Demo", lastName: String(i + 1), status: "ACTIVE" },
  }));
  const assessments = data.assessments.filter((row) => row.courseId === course.id);
  const marks = data.marks.filter((m) => enrolments.some((row) => row.id === m.enrolmentId))
    .map((row) => ({ ...row, assessmentCourse: course.id, enrolmentCourse: course.id }));
  const state = { results: [] as Result[], writes: 0, failAt: 0, conflict: "" };
  const db = {
    async $transaction(work: (tx: object) => Promise<unknown>, options: { isolationLevel: string }) {
      const staged = state.results.map((row) => ({ ...row }));
      const tx = {
        $executeRaw: async (sql: TemplateStringsArray) => {
          assert.equal(sql[0].includes("READ ONLY"), options.isolationLevel === "RepeatableRead");
        },
        $queryRaw: async (sql: TemplateStringsArray, id: string) => {
          if (sql[0].includes("CASE WHEN")) return marks;
          return id === course.id ? [{ id }] : [];
        },
        users: { findFirst: async ({ where }: { where: { id: string; role: string; status: string } }) => {
          assert.equal(where.role, "ADMIN");
          if (where.status === undefined) return where.id === "admin" ? { id: "admin" } : null;
          assert.equal(where.status, "ACTIVE");
          return where.id === "admin" ? { id: "admin" } : null;
        } },
        courses: { findMany: async () => [{ ...course, enrolments }] },
        courseLecturers: { findMany: async () => [] },
        assessments: { findMany: async () => assessments },
        result: {
          findMany: async () => staged,
          createMany: async ({ data }: { data: Result[] }) => {
            state.writes++;
            if (state.conflict) throw new Prisma.PrismaClientKnownRequestError("test conflict", {
              code: state.conflict, clientVersion: "test",
            });
            for (const [i, row] of data.entries()) {
              assert.deepEqual(Object.keys(row).sort(),
                ["calculatedAt", "enrolmentId", "finalPercentage", "grade", "outcome", "status"]);
              staged.push({ ...row, id: String(i), remarks: null, createdAt: row.calculatedAt!,
                updatedAt: row.calculatedAt!, publishedAt: null, publishedById: null });
            }
            return { count: data.length };
          },
          updateMany: async ({ where, data }: { where: Result; data: Partial<Result> }) => {
            if (data.status === "PUBLISHED") {
              assert.deepEqual(where, { id: { in: staged.map((row) => row.id) }, enrolment: { courseId: course.id },
                status: "DRAFT", publishedAt: null, publishedById: null });
              assert.deepEqual(Object.keys(data).sort(), ["publishedAt", "publishedById", "status"]);
              const count = ++state.writes === state.failAt ? staged.length - 1 : staged.length;
              for (const row of staged.slice(0, count)) Object.assign(row, data);
              return { count };
            }
            const row = staged.find((item) => item.id === where.id)!;
            assert.deepEqual(where, { id: row.id, enrolmentId: row.enrolmentId, updatedAt: row.updatedAt,
              status: "DRAFT", publishedAt: null, publishedById: null });
            assert.deepEqual(Object.keys(data).sort(), ["calculatedAt", "finalPercentage", "grade", "outcome"]);
            if (++state.writes === state.failAt) return { count: 0 };
            Object.assign(row, data);
            return { count: 1 };
          },
        },
      };
      const result = await work(tx);
      state.results = staged;
      return result;
    },
  } as unknown as PrismaClient;
  const review = () => createReadinessService(db).getOffering("admin", course.id);
  const generate = (version: string) => saveDrafts(db, "admin", course.id, "generate", version);
  const recalculate = (version: string) => saveDrafts(db, "admin", course.id, "recalculate", version);
  const publish = (version: string) => publishResults(db, "admin", course.id, version, true);
  return { db, course, enrolments, assessments, marks, state, review, generate, recalculate, publish };
}

test("mock generation writes one draft per enrolment and refreshes the full preview", async () => {
  const { state, review, generate, recalculate } = mockOffering();
  const ready = await review();
  assert.equal(ready.summary.draftOperation, "generate");
  assert.deepEqual(await generate(ready.version), { total: 10, changed: 10 });
  assert.equal(new Set(state.results.map((row) => row.enrolmentId)).size, 10);
  assert.ok(state.results.every((row) => row.status === "DRAFT" && row.calculatedAt && !row.publishedAt && !row.publishedById));
  const draft = await review();
  assert.equal(draft.summary.draftOperation, "recalculate");
  const { students, statistics } = prepareReview(draft);
  assert.equal(students[0].studentNumber, "DEMO001");
  assert.deepEqual(students[0].scores, ["83", "15", "76"]);
  assert.equal(students[0].finalPercentage, "77.90");
  assert.equal(students[0].grade, "A");
  assert.equal(students[0].gradeDetails, "3.70 · Distinction");
  assert.equal(students[0].outcome, "PASS");
  assert.equal(statistics?.distribution.reduce((n, band) => n + band.count, 0), 10);
  await assert.rejects(generate(ready.version), /changed/);
  await assert.rejects(generate(draft.version), /already exist/);
  assert.deepEqual(await recalculate(draft.version), { total: 10, changed: 0 });
  assert.equal(state.writes, 1);
});

test("mock service checks active admin and offering for both operations", async () => {
  const { db, course, state, review } = mockOffering();
  const { version } = await review();
  for (const op of ["generate", "recalculate"] as const) {
    for (const user of ["", "student", "lecturer", "disabled", "unknown"]) {
      await assert.rejects(saveDrafts(db, user, course.id, op, version), { code: "FORBIDDEN" });
    }
    for (const id of ["", "  ", "bad/id", "x".repeat(201), "unknown", null as unknown as string]) {
      await assert.rejects(saveDrafts(db, "admin", id, op, version), { code: "NOT_FOUND" });
    }
  }
  assert.equal(state.writes, 0);
});

test("mock service rejects stale reviews including changed scores or student links with unchanged dates", async () => {
  const { state, review, generate, marks, enrolments } = mockOffering();
  const { version } = await review();
  marks[0].score = new Prisma.Decimal(82);
  await assert.rejects(generate(version), /changed/);
  const next = await review();
  enrolments[0].studentId = "replacement";
  await assert.rejects(generate(next.version), /changed/);
  marks[0].score = null;
  await assert.rejects(generate((await review()).version), /missing/);
  assert.equal(state.writes, 0);
});

test("mock guarded update failure aborts the batch and successful recovery preserves business fields", async () => {
  const { state, review, generate, recalculate } = mockOffering();
  await generate((await review()).version);
  const original = await review();
  const { id, createdAt } = state.results[0];
  state.results[0].remarks = "Review complete";
  state.results[0].grade = "F";
  state.results[1].grade = "F";
  await assert.rejects(recalculate(original.version), /changed/);
  const blocked = await review();
  assert.equal(blocked.summary.status, "BLOCKED");
  state.failAt = state.writes + 2;
  await assert.rejects(recalculate(blocked.version), /changed/);
  assert.equal(state.results[0].grade, "F");
  assert.deepEqual(await recalculate(blocked.version), { total: 10, changed: 2 });
  assert.equal(state.results[0].remarks, "Review complete");
  assert.equal(state.results[0].id, id);
  assert.equal(state.results[0].createdAt, createdAt);
  assert.equal((await review()).summary.status, "DRAFT");
});

test("mock unique and transaction conflicts report a refresh without retrying writes", async () => {
  for (const code of ["P2002", "P2034"]) {
    const { state, review, generate } = mockOffering();
    state.conflict = code;
    await assert.rejects(generate((await review()).version), /Refresh/);
    assert.equal(state.writes, 1);
    assert.equal(state.results.length, 0);
  }
});

async function reviewedDrafts() {
  const offering = mockOffering();
  await offering.generate((await offering.review()).version);
  return offering;
}

test("mock publication preserves all calculations, identifiers, remarks, statistics and the zero score", async () => {
  const { state, review, publish, generate, recalculate } = await reviewedDrafts();
  state.results[2].remarks = "Business remark";
  const before = state.results.map((row) => ({ ...row }));
  const draft = await review();
  assert.equal(draft.publicationIssue, null);
  const stats = prepareReview(draft).statistics!;
  assert.deepEqual([stats.average, stats.passes, stats.failures, stats.passRate], ["64.09", 9, 1, "90.00"]);
  assert.equal(await publish(draft.version), 10);
  const publishedAt = state.results[0].publishedAt;
  assert.ok(publishedAt instanceof Date);
  assert.deepEqual(state.results, before.map((row) => ({
    ...row, status: "PUBLISHED", publishedById: "admin", publishedAt,
  })));
  const published = await review();
  assert.deepEqual(published.publication, { count: 10, publisher: "Administrator", publishedAt: publishedAt.toISOString() });
  assert.equal(published.summary.status, "PUBLISHED");
  assert.equal(published.summary.draftOperation, null);
  assert.equal(published.releasedMarks.some((row) => row.score === "0"), true);
  assert.deepEqual(prepareReview(published).statistics, stats);
  await assert.rejects(publish(draft.version), /locked/);
  for (const operation of [generate, recalculate, publish]) await assert.rejects(operation(published.version), /locked/);
  assert.equal(state.writes, 2);
});

test("mock publication requires active admin, valid offering, strict confirmation and drafts", async () => {
  const { db, course, state, review, publish } = mockOffering();
  const { version } = await review();
  for (const denied of ["", "student", "lecturer", "disabled", "unknown"]) {
    await assert.rejects(publishResults(db, denied, course.id, version, true), { code: "FORBIDDEN" });
  }
  for (const id of ["", "bad/id", "unknown", null as unknown as string]) {
    await assert.rejects(publishResults(db, "admin", id, version, true), { code: "NOT_FOUND" });
  }
  for (const value of [false, undefined, "true", 1]) {
    await assert.rejects(publishResults(db, "admin", course.id, version, value as boolean), /Confirm/);
  }
  await assert.rejects(publish(version), /draft results/);
  assert.equal(state.writes, 0);
});

test("mock publication checks the reviewed roster, assessment definitions, marks and draft versions", async () => {
  const { state, review, publish, enrolments, assessments, marks } = await reviewedDrafts();
  const initial = await review();
  // Offsetting changes leave the recomputed percentage and source dates unchanged.
  marks[0].score = new Prisma.Decimal(84);
  marks[1].score = new Prisma.Decimal("14.7");
  assert.equal((await review()).publicationIssue, null);
  await assert.rejects(publish(initial.version), /Refresh/);
  for (const change of [
    () => { enrolments[0].studentId = "another-student"; },
    () => { assessments[0].name = "Updated title"; },
    () => { state.results[0].updatedAt = new Date(0); },
  ]) {
    const { version } = await review();
    change();
    await assert.rejects(publish(version), /Refresh/);
  }
  state.results[0].finalPercentage = new Prisma.Decimal("77.91");
  const stale = await review();
  assert.match(stale.publicationIssue!, /Recalculate/);
  await assert.rejects(publish(stale.version), /Recalculate/);
  assert.equal(state.writes, 1);
});

test("mock partial publication aborts the transaction and leaves every draft intact", async () => {
  const { state, review, publish } = await reviewedDrafts();
  const before = state.results.map((row) => ({ ...row }));
  state.failAt = state.writes + 1;
  await assert.rejects(publish((await review()).version), /Refresh/);
  assert.deepEqual(state.results, before);
});

test("mock mixed results stay locked and inconsistent historical metadata is never guessed", async () => {
  const { state, review, publish, generate, recalculate, marks } = await reviewedDrafts();
  const now = new Date();
  Object.assign(state.results[0], { status: "PUBLISHED", publishedAt: now, publishedById: "admin" });
  Object.assign(state.results[1], { status: "PUBLISHED", publishedAt: new Date(now.getTime() + 1), publishedById: "other" });
  marks.pop();
  const detail = await review();
  assert.equal(detail.summary.status, "BLOCKED");
  assert.deepEqual(detail.publication, { count: 2, publisher: null, publishedAt: null });
  for (const operation of [generate, recalculate, publish]) await assert.rejects(operation(detail.version), /locked/);
  assert.equal(state.writes, 1);
});
