import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createReadinessService, ReadinessServiceError } from "../../src/lib/results/server/service";

// Only an explicitly configured, migrated local test database may receive these temporary rows.
const testUrl = process.env.SMS_TEST_DATABASE_URL;

test("administrator access, offering isolation, released scores and inconsistent links", {
  skip: !testUrl && "Set SMS_TEST_DATABASE_URL to an isolated, migrated local sms_test database",
}, async () => {
  assert.ok(URL.canParse(testUrl!), "Invalid test database configuration.");
  const url = new URL(testUrl!);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.ok(url.pathname === "/sms_test" && (url.searchParams.get("schema") ?? "public") === "public");
  assert.ok([...url.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl! }) });
  const service = createReadinessService(db);
  const prefix = randomUUID();
  const id = (suffix: string) => prefix + "-" + suffix;
  const [admin, student, lecturer, disabled] = ["admin", "student", "lecturer", "disabled"].map(id);
  const courses = [id("first"), id("second")];
  const assessments = [id("released"), id("draft")];
  const rejected = (code: ReadinessServiceError["code"]) => (error: unknown) =>
    error instanceof ReadinessServiceError && error.code === code;

  try {
    const [target] = await db.$queryRaw<{ db: string; schema: string }[]>`SELECT current_database() AS db, current_schema() AS schema`;
    assert.ok(target.db === "sms_test" && target.schema === "public");
    try {
      await db.users.createMany({ data: [
        { id: admin, role: "ADMIN", status: "ACTIVE" },
        { id: student, role: "STUDENT", status: "ACTIVE" },
        { id: lecturer, role: "LECTURER", status: "ACTIVE" },
        { id: disabled, role: "ADMIN", status: "DISABLED" },
      ].map((account) => ({
        ...account, role: account.role as "ADMIN" | "LECTURER" | "STUDENT", status: account.status as "ACTIVE" | "DISABLED",
        email: account.id + "@integration.invalid", passwordHash: randomBytes(32).toString("hex"),
      })) });
      await db.student.create({ data: {
        id: id("profile"), userId: student, studentId: id("number"), firstName: "Test", lastName: "Student",
        programme: "Testing", intake: "TEST", yearOfStudy: 1,
      } });
      await db.lecturers.create({ data: {
        id: id("staff"), userId: lecturer, staffId: id("staff"), firstName: "Test", lastName: "Lecturer",
      } });
      await db.courses.createMany({ data: courses.map((courseId, index) => ({
        id: courseId, code: prefix, name: "Testing", semester: "TEST", groupNumber: index + 1,
      })) });
      await db.enrolments.createMany({ data: courses.map((courseId) => ({
        id: courseId, studentId: id("profile"), courseId, registeredById: admin,
      })) });
      const now = new Date();
      await db.assessments.createMany({ data: [
        { id: assessments[0], courseId: courses[0], name: "Released", type: "TEST", weight: 100, maxMark: 50,
          status: "RELEASED", submittedById: id("staff"), submittedAt: now, releasedAt: now },
        { id: assessments[1], courseId: courses[1], name: "Draft", type: "TEST", weight: 100, maxMark: 50 },
      ] });
      await db.marks.createMany({ data: [
        { assessmentId: assessments[0], enrolmentId: courses[0], score: 0 },
        { assessmentId: assessments[1], enrolmentId: courses[1], score: 37 },
      ] });

      for (const user of ["", id("unknown"), student, lecturer, disabled]) {
        await assert.rejects(service.getDashboard(user), rejected("FORBIDDEN"));
        await assert.rejects(service.getOffering(user, courses[0]), rejected("FORBIDDEN"));
      }
      await assert.rejects(service.getOffering(admin, id("missing")), rejected("NOT_FOUND"));
      const dashboard = await service.getDashboard(admin);
      const own = dashboard.offerings.filter((item) => courses.includes(item.id));
      assert.deepEqual(own.map((item) => item.status), ["READY", "BLOCKED"]);
      assert.ok(!JSON.stringify(own).includes(id("number")));
      const first = await service.getOffering(admin, courses[0]);
      assert.deepEqual(first.summary, own[0]);
      assert.equal(first.enrolments[0].studentNumber, id("number"));
      assert.equal(first.releasedMarks[0].score, "0");
      const second = await service.getOffering(admin, courses[1]);
      assert.deepEqual(second.releasedMarks, []);
      assert.equal(second.assessments[0].status, "DRAFT");

      await db.marks.create({ data: { assessmentId: assessments[0], enrolmentId: courses[1], score: 19 } });
      for (const courseId of courses) {
        const detail = await service.getOffering(admin, courseId);
        assert.ok(detail.summary.issues.some((issue) => issue.code === "MARK_RELATIONSHIP"));
        assert.ok(detail.releasedMarks.every((mark) => mark.score !== "19"));
      }
    } finally {
      await db.$transaction([
        db.marks.deleteMany({ where: { assessmentId: { in: assessments } } }),
        db.assessments.deleteMany({ where: { id: { in: assessments } } }),
        db.enrolments.deleteMany({ where: { id: { in: courses } } }),
        db.courses.deleteMany({ where: { id: { in: courses } } }),
        db.student.deleteMany({ where: { id: id("profile") } }),
        db.lecturers.deleteMany({ where: { id: id("staff") } }),
        db.users.deleteMany({ where: { id: { in: [admin, student, lecturer, disabled] } } }),
      ]);
    }
  } finally {
    await db.$disconnect();
  }
});
