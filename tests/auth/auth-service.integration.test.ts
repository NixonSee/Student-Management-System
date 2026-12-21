import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "../../src/lib/auth/password";
import { createAuthService } from "../../src/lib/auth/service";

const testUrl = process.env.SMS_TEST_DATABASE_URL;
test("auth service authenticates three roles and rejects disabled or changed accounts", {
  skip: !testUrl && "Set SMS_TEST_DATABASE_URL to an isolated local sms_test database",
}, async () => {
  const parsed = new URL(testUrl!);
  assert.ok(["postgres:", "postgresql:"].includes(parsed.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname));
  assert.equal(parsed.pathname, "/sms_test");
  assert.equal(parsed.searchParams.get("schema") ?? "public", "public");
  assert.ok([...parsed.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl! }) });
  const auth = createAuthService(db, randomBytes(32));
  const prefix = randomUUID();
  const id = (suffix: string) => `${prefix}-${suffix}`;
  const password = "Only for integration tests 2026";
  const roles = ["ADMIN", "LECTURER", "STUDENT", "LECTURER", "LECTURER"] as const;
  const ids = roles.map((_, index) => id(String(index)));
  const email = (index: number) => `${ids[index]}@integration.invalid`;
  let verifiedDb = false;
  try {
    const [database] = await db.$queryRaw<{ database: string }[]>`SELECT current_database() AS database`;
    assert.equal(database.database, "sms_test");
    verifiedDb = true;
    for (let index = 0; index < ids.length; index++) {
      await db.users.create({ data: { id: ids[index], email: email(index), role: roles[index],
        status: index === 3 ? "DISABLED" : "ACTIVE", passwordHash: await hashPassword(password) } });
    }
    await db.lecturers.createMany({ data: [
      { id: id("lecturer"), userId: ids[1], staffId: id("staff"), firstName: "Test", lastName: "Lecturer" },
      { id: id("disabled-lecturer"), userId: ids[3], staffId: id("disabled-staff"), firstName: "Disabled", lastName: "Lecturer" },
    ] });
    await db.student.create({ data: { id: id("student"), userId: ids[2], studentId: id("student-number"),
      firstName: "Test", lastName: "Student", programme: "Test", intake: "TEST", yearOfStudy: 1 } });
    const logins = [];
    for (let index = 0; index < 3; index++) {
      const result = await auth.authenticate(email(index).toUpperCase(), password);
      assert.ok(result);
      assert.equal(result.user.role, roles[index]);
      assert.deepEqual(await auth.readSession(result.token), result.user);
      assert.ok(!Object.hasOwn(result.user, "passwordHash"));
      logins.push(result);
    }
    assert.equal(await auth.authenticate(email(0), "wrong password"), null);
    assert.equal(await auth.authenticate(email(3), password), null);
    assert.equal(await auth.authenticate(email(4), password), null); // no lecturer profile
    assert.equal(await auth.authenticate("missing@integration.invalid", password), null);
    assert.equal(await auth.readSession(logins[1].token + "tampered"), null);
    await db.lecturers.update({ where: { id: id("lecturer") }, data: { status: "INACTIVE" } });
    assert.equal(await auth.readSession(logins[1].token), null);
    await db.users.update({ where: { id: ids[0] }, data: { status: "DISABLED" } });
    assert.equal(await auth.readSession(logins[0].token), null);
    await db.users.update({ where: { id: ids[2] }, data: { passwordHash: await hashPassword("Different integration password") } });
    assert.equal(await auth.readSession(logins[2].token), null);
  } finally {
    try {
      if (verifiedDb) {
        await db.$transaction([
          db.lecturers.deleteMany({ where: { userId: { in: ids } } }),
          db.student.deleteMany({ where: { userId: { in: ids } } }),
          db.users.deleteMany({ where: { id: { in: ids } } }),
        ]);
      }
    } finally { await db.$disconnect(); }
  }
});
