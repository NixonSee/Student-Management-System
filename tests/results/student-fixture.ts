import assert from "node:assert/strict";
import { Prisma, type PrismaClient } from "../../src/generated/prisma/client";

export const actor = { id: "account-A", role: "STUDENT" } as const;
export const other = { id: "account-B", role: "STUDENT" } as const;
const registeredAt = new Date("2024-01-01");
const releasedAt = new Date("2024-02-01");
const calculatedAt = new Date("2024-02-02");
const publishedAt = new Date("2024-02-03T18:00:00Z");
const decimal = (n: number) => new Prisma.Decimal(n);

export function offering(id: string, semester: string, name: string, credits: number | null = null, studentId = "profile-A") {
  return { id, studentId, registeredAt, course: { semester, name, code: "MOD-" + id, credits } };
}

export function result(enrolmentId: string, percent: number, grade: string, outcome = "PASS", status = "PUBLISHED") {
  return { enrolmentId, finalPercentage: decimal(percent), grade, outcome, status, calculatedAt, publishedAt,
    publishedById: "private-publisher", remarks: "private-remark" };
}

// In-memory substitute with two owners. Check the actual query predicates, including the marks scope.
export function fixture() {
  const profiles = [
    { id: "profile-A", userId: actor.id, studentId: "S001", firstName: "Zoë", lastName: "García",
      programme: "Software Systems", intake: "Spring", status: "ACTIVE", user: { role: "STUDENT", status: "ACTIVE" } },
    { id: "profile-B", userId: other.id, studentId: "S002", firstName: "Other", lastName: "Student",
      programme: "Physics", intake: "Summer", status: "ACTIVE", user: { role: "STUDENT", status: "ACTIVE" } },
  ];
  const roster = [
    offering("01", "2024-S1", "Web Development", 4), offering("02", "2024-S1", "Computer Networks", 3),
    offering("03", "2024-S2", "Artificial Intelligence"), offering("04", "2024-S2", "Data Analytics"),
    offering("05", "2024-S2", "Cybersecurity"), offering("06", "2024-S2", "Development and Operations"),
    offering("07", "2024-S2", "Software Engineering"), offering("08", "2024-S2", "Database Systems"),
    offering("09", "2024-S1", "Other private module", null, "profile-B"),
  ];
  const rows = [
    result("01", 76, "A"), result("02", 45, "D", "FAIL"), result("03", 77.9, "A"), result("04", 70, "B+"),
    result("05", 96.81, "A+", "PASS", "DRAFT"), result("09", 0, "F-", "FAIL"),
  ];
  function assessment(id: string, name: string, maximum: number, weight: number) {
    return { id, name, maxMark: decimal(maximum), weight: decimal(weight), status: "RELEASED", releasedAt,
      updatedAt: releasedAt };
  }
  const assessments = [assessment("a", "Assignment", 100, 30), assessment("b", "Final Examination", 100, 50),
    assessment("c", "Quiz", 20, 20)];
  const marks = assessments.map(({ id }, index) => ({
    assessmentId: id, score: decimal([83, 76, 15][index]), updatedAt: releasedAt,
  }));
  const detailReads: string[][] = [];
  let inTransaction = false;
  const tx = {
    async $executeRaw(sql: TemplateStringsArray) { assert.equal(sql[0], "SET TRANSACTION READ ONLY"); },
    student: {
      async findUnique({ where }: Prisma.StudentFindUniqueArgs) {
        assert.deepEqual(where.status, { in: ["ACTIVE", "GRADUATED"] });
        assert.deepEqual(where.user, { role: "STUDENT", status: "ACTIVE" });
        return profiles.find(p => p.userId === where.userId && ["ACTIVE", "GRADUATED"].includes(p.status)
          && p.user.role === "STUDENT" && p.user.status === "ACTIVE") ?? null;
      },
    },
    enrolments: {
      async findMany({ where, select }: Prisma.EnrolmentsFindManyArgs) {
        assert.ok(where?.studentId);
        const own = roster.filter(e => e.studentId === where.studentId);
        if (!select?.marks) return own;
        const ids = (where.id as { in: string[] }).in;
        assert.ok(ids.every(id => own.some(e => e.id === id)));
        detailReads.push(ids);
        return ids.includes("03") ? [{ id: "03", course: { assessments }, marks }] : [];
      },
    },
    result: {
      async findMany({ where, select }: Prisma.ResultFindManyArgs) {
        assert.equal(where?.status, "PUBLISHED");
        assert.ok(!select?.remarks && !select?.publishedBy);
        const owner = where.enrolment?.studentId;
        assert.ok(owner);
        return rows.filter(r => r.status === where.status
          && roster.some(e => e.studentId === owner && e.id === r.enrolmentId));
      },
    },
  };
  const db = {
    async $transaction(fn: (arg: typeof tx) => Promise<unknown>, options: { isolationLevel: string }) {
      assert.equal(options.isolationLevel, "RepeatableRead");
      inTransaction = true;
      try { return await fn(tx); } finally { inTransaction = false; }
    },
  } as unknown as PrismaClient;
  return { db, tx, profiles, roster, rows, marks, assessments, detailReads, inTransaction: () => inTransaction };
}
