import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createLecturerService, LecturerServiceError } from "../../src/lib/lecturer/server/service";

// Opt-in test: use a dedicated local sms_test database with the shared migration applied.
// Unique fixture IDs isolate this run. Never run this test against sms_db or production.
const testUrl = process.env.SMS_TEST_DATABASE_URL;

test("Prisma lecturer service: access checks, assessment management, persisted draft, submit and release", {
  skip: !testUrl && "Set SMS_TEST_DATABASE_URL to an isolated local sms_test database",
}, async () => {
  const parsed = new URL(testUrl!);
  assert.ok(["postgres:", "postgresql:"].includes(parsed.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname));
  assert.equal(parsed.pathname, "/sms_test");
  assert.equal(parsed.searchParams.get("schema") ?? "public", "public");
  assert.ok([...parsed.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl! }) });
  const service = createLecturerService(db);
  const prefix = `IT-${randomUUID()}`;
  const id = (suffix: string) => `${prefix}-${suffix}`;
  const users = ["lecturer", "other", "student", "admin", "disabled"].map(id);
  const courses = [id("course"), id("other-course")];
  const rejected = (code: LecturerServiceError["code"]) => (error: unknown) =>
    error instanceof LecturerServiceError && error.code === code;

  try {
    const [database] = await db.$queryRaw<{ database: string }[]>`SELECT current_database() AS database`;
    assert.equal(database.database, "sms_test");
    await db.users.createMany({ data: [
      { id: users[0], role: "LECTURER", status: "ACTIVE" },
      { id: users[1], role: "LECTURER", status: "ACTIVE" },
      { id: users[2], role: "STUDENT", status: "ACTIVE" },
      { id: users[3], role: "ADMIN", status: "ACTIVE" },
      { id: users[4], role: "LECTURER", status: "DISABLED" },
    ].map((user) => ({ ...user, role: user.role as "LECTURER" | "STUDENT" | "ADMIN", status: user.status as "ACTIVE" | "DISABLED",
      email: `${user.id.toLowerCase()}@integration.invalid`, passwordHash: randomBytes(64).toString("hex") })) });
    await db.lecturers.createMany({ data: [0, 1, 4].map((index) => ({
      id: id(`profile-${index}`), userId: users[index], staffId: id(`staff-${index}`),
      firstName: "Integration", lastName: "Lecturer", status: "ACTIVE",
    })) });
    await db.student.create({ data: { id: id("student-profile"), userId: users[2], studentId: id("student-number"),
      firstName: "Integration", lastName: "Student", programme: "Test", intake: "TEST", yearOfStudy: 1 } });
    await db.courses.createMany({ data: courses.map((course) => ({
      id: course, code: course, name: "Integration course", semester: "2026-S2", groupNumber: 1,
    })) });
    await db.courseLecturers.createMany({ data: [
      { courseId: courses[0], lecturerId: id("profile-0") },
      { courseId: courses[1], lecturerId: id("profile-1") },
    ] });
    await db.enrolments.createMany({ data: courses.map((courseId, index) => ({
      id: id(`enrolment-${index}`), courseId, studentId: id("student-profile"), registeredById: users[3],
    })) });
    await assert.rejects(service.getWorkspace(""), rejected("FORBIDDEN"));
    await assert.rejects(service.getWorkspace(undefined as unknown as string), rejected("FORBIDDEN"));
    await assert.rejects(service.getWorkspace(users[2]), rejected("FORBIDDEN"));
    await assert.rejects(service.getWorkspace(users[3]), rejected("FORBIDDEN"));
    await assert.rejects(service.getWorkspace(users[4]), rejected("FORBIDDEN"));
    const workspace = await service.getWorkspace(users[0]);
    assert.deepEqual(workspace.courses.map((course) => course.id), [courses[0]]);
    assert.equal(workspace.roster.length, 1);
    assert.equal(workspace.roster[0].studentNumber, id("student-number"));
    const input = { name: "Assignment", type: "ASSIGNMENT", maxMark: "100", weight: "60" };
    await assert.rejects(service.createAssessment(users[0], courses[1], input), rejected("NOT_FOUND"));
    const assessment = await service.createAssessment(users[0], courses[0], input);
    await assert.rejects(service.createAssessment(users[0], courses[0], input), rejected("INVALID"));
    const enrolment = id("enrolment-0");
    const extra = await service.createAssessment(users[0], courses[0], { ...input, name: "Extra quiz", weight: "40" });
    const edit = { name: "Revised quiz", type: "QUIZ", maxMark: "20", weight: "40" };
    await assert.rejects(service.updateAssessment(users[1], courses[0], extra.id, edit), rejected("NOT_FOUND"));
    await assert.rejects(service.deleteAssessment(users[2], courses[0], extra.id), rejected("FORBIDDEN"));
    await assert.rejects(service.deleteAssessment(users[4], courses[0], extra.id), rejected("FORBIDDEN"));
    await assert.rejects(service.deleteAssessment(users[1], courses[0], extra.id), rejected("NOT_FOUND"));
    await assert.rejects(service.updateAssessment(users[0], courses[0], extra.id, { ...edit, weight: "40.01" }), rejected("INVALID"));
    await assert.rejects(service.updateAssessment(users[0], courses[0], extra.id, { ...edit, maxMark: "0" }), rejected("INVALID"));
    const updated = await service.updateAssessment(users[0], courses[0], extra.id, edit);
    assert.equal(updated.id, extra.id);
    assert.equal(updated.name, "Revised quiz");
    assert.equal(updated.maxMark, 20);
    assert.equal(updated.weight, 40);
    assert.equal(updated.type, "QUIZ");
    assert.equal(updated.status, "DRAFT");
    assert.equal((await db.assessments.findUniqueOrThrow({ where: { id: extra.id } })).name, "Revised quiz");
    // Saving a blank score may create a null placeholder; it is safe to remove.
    await service.changeMarks(users[0], courses[0], extra.id, "save", { [enrolment]: "" });
    assert.equal(await db.marks.count({ where: { assessmentId: extra.id, score: { not: null } } }), 0);
    await service.deleteAssessment(users[0], courses[0], extra.id);
    assert.equal(await db.assessments.count({ where: { id: extra.id } }), 0);
    assert.equal(await db.marks.count({ where: { assessmentId: extra.id } }), 0);
    await assert.rejects(service.deleteAssessment(users[0], courses[0], extra.id), rejected("NOT_FOUND"));
    const replacement = await service.createAssessment(users[0], courses[0], { ...edit, weight: "40" });
    await service.deleteAssessment(users[0], courses[0], replacement.id);

    await assert.rejects(service.changeMarks(users[1], courses[0], assessment.id, "save", { [enrolment]: "50" }), rejected("NOT_FOUND"));
    await assert.rejects(service.changeMarks(users[0], courses[0], assessment.id, "save", { [id("enrolment-1")]: "50" }), rejected("INVALID"));
    await assert.rejects(service.changeMarks(users[0], courses[0], assessment.id, "submit", {}), rejected("INVALID"));
    await assert.rejects(service.changeMarks(users[0], courses[0], assessment.id, "save", { [enrolment]: "100.01" }), rejected("INVALID"));
    assert.equal(await db.marks.count({ where: { assessmentId: assessment.id } }), 0);
    await service.changeMarks(users[0], courses[0], assessment.id, "save", { [enrolment]: "0" });
    await assert.rejects(service.updateAssessment(users[0], courses[0], assessment.id, edit), rejected("INVALID"));
    await assert.rejects(service.deleteAssessment(users[0], courses[0], assessment.id), rejected("INVALID"));
    const draft = await service.getWorkspace(users[0]);
    assert.equal(draft.marks.find((mark) => mark.assessmentId === assessment.id)?.score, 0);
    await assert.rejects(service.changeMarks(users[0], courses[0], assessment.id, "release", {}), rejected("INVALID"));
    await service.changeMarks(users[0], courses[0], assessment.id, "save", { [enrolment]: "84.25" });
    const submitted = await service.changeMarks(users[0], courses[0], assessment.id, "submit", {});
    assert.equal(submitted.assessment.status, "SUBMITTED");
    await assert.rejects(service.updateAssessment(users[0], courses[0], assessment.id, edit), rejected("INVALID"));
    await assert.rejects(service.deleteAssessment(users[0], courses[0], assessment.id), rejected("INVALID"));
    assert.equal(submitted.assessment.submittedById, id("profile-0"));
    assert.ok(submitted.assessment.submittedAt);
    assert.equal(submitted.marks[0].score, 84.25);
    await assert.rejects(service.changeMarks(users[0], courses[0], assessment.id, "save", { [enrolment]: "90" }), rejected("INVALID"));
    const released = await service.changeMarks(users[0], courses[0], assessment.id, "release", { [enrolment]: "99" });
    assert.equal(released.assessment.status, "RELEASED");
    await assert.rejects(service.updateAssessment(users[0], courses[0], assessment.id, edit), rejected("INVALID"));
    await assert.rejects(service.deleteAssessment(users[0], courses[0], assessment.id), rejected("INVALID"));
    assert.ok(released.assessment.releasedAt);
    assert.equal(released.marks[0].score, 84.25);
    assert.equal(await db.result.count({ where: { enrolmentId: enrolment } }), 0);
    await assert.rejects(service.changeMarks(users[0], courses[0], assessment.id, "release", {}), rejected("INVALID"));
  } finally {
    // Delete only this test run's own records, in FK-safe order.
    // If the verified database is not sms_test, do not issue any cleanup writes.
    try {
      const [database] = await db.$queryRaw<{ database: string }[]>`SELECT current_database() AS database`;
      if (database.database === "sms_test") {
        await db.$transaction([
          db.marks.deleteMany({ where: { assessment: { courseId: { in: courses } } } }),
          db.assessments.deleteMany({ where: { courseId: { in: courses } } }),
          db.enrolments.deleteMany({ where: { courseId: { in: courses } } }),
          db.courseLecturers.deleteMany({ where: { courseId: { in: courses } } }),
          db.courses.deleteMany({ where: { id: { in: courses } } }),
          db.student.deleteMany({ where: { id: id("student-profile") } }),
          db.lecturers.deleteMany({ where: { userId: { in: users } } }),
          db.users.deleteMany({ where: { id: { in: users } } }),
        ]);
      }
    } finally { await db.$disconnect(); }
  }
});
