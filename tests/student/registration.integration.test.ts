import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";
import { createAuthService } from "../../src/lib/auth/service";
import { createInvitation } from "../../src/lib/student/invitation";
import { createStudentService } from "../../src/lib/student/service";

const url = process.env.SMS_TEST_DATABASE_URL;

test("student registration, activation and profile management", {
  skip: !url && "Set SMS_TEST_DATABASE_URL to a migrated local sms_test database",
}, async (t) => {
  const target = new URL(url!);
  assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname));
  assert.equal(target.pathname, "/sms_test");
  assert.equal(target.searchParams.get("schema") ?? "public", "public");
  assert.ok([...target.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));

  const connect = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  const db = connect();
  t.after(() => db.$disconnect());
  const [actual] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  assert.equal(actual.name, "sms_test");

  const prefix = randomUUID();
  const email = (name: string) => `${name}-${prefix}@integration.invalid`;
  const number = (name: string) => `${name}-${prefix}`.toUpperCase();
  const [admin, lecturer, disabledAdmin] = ["admin", "lecturer", "disabled"].map(email);
  const studentEmail = email("student");
  const addresses = [admin, lecturer, disabledAdmin, studentEmail, email("other"), email("unused")];
  const service = createStudentService(db);
  const auth = createAuthService(db, randomBytes(32));
  const password = randomUUID();

  function form(id: string, login: string) {
    const data = new FormData();
    for (const [name, value] of Object.entries({
      studentId: id, email: login, firstName: "Sample", lastName: "Student",
      programme: "Computing", intake: "2026", yearOfStudy: "1", status: "ACTIVE",
    })) data.set(name, value);
    return data;
  }

  try {
    await db.users.createMany({ data: [
      { id: admin, email: admin, role: "ADMIN", status: "ACTIVE", passwordHash: randomUUID() },
      { id: lecturer, email: lecturer, role: "LECTURER", status: "ACTIVE", passwordHash: randomUUID() },
      { id: disabledAdmin, email: disabledAdmin, role: "ADMIN", status: "DISABLED", passwordHash: randomUUID() },
    ] });
    const student = await service.saveRecord(admin, null, form(number("A"), studentEmail));
    const other = await service.saveRecord(admin, null, form(number("B"), email("other")));
    assert.ok(student.ok && other.ok);
    const load = () => db.student.findUniqueOrThrow({ where: { id: student.id } });
    const original = await load();
    const second = await db.student.findUniqueOrThrow({ where: { id: other.id } });
    const version = { id: original.id, updatedAt: original.updatedAt.toISOString() };

    await t.test("registration creates an active profile and a disabled student login", async () => {
      assert.equal(original.status, "ACTIVE");
      const account = await db.users.findUniqueOrThrow({ where: { email: studentEmail } });
      assert.equal(account.role, "STUDENT");
      assert.equal(account.status, "DISABLED");
      assert.equal(account.id, original.userId);
      assert.equal(await service.ownProfile(original.userId), null);
      assert.equal(await auth.authenticate(studentEmail, password), null);
    });

    await t.test("duplicate IDs and emails leave no partial records, including failed edits", async () => {
      for (const data of [
        form(number("A").toLowerCase(), email("unused")),
        form(number("C"), studentEmail.toUpperCase()),
        form(number("C"), lecturer),
      ]) {
        const result = await service.saveRecord(admin, null, data);
        assert.ok(!result.ok);
        assert.match(result.error, /already in use/);
      }
      assert.equal(await db.users.count({ where: { email: email("unused") } }), 0);
      assert.equal(await db.student.count({ where: { studentId: number("C") } }), 0);
      const conflict = form(number("A"), email("other"));
      conflict.set("programme", "Changed");
      assert.equal((await service.saveRecord(admin, version, conflict)).ok, false);
      assert.deepEqual(await load(), original);
    });

    await t.test("invalid, expired, replaced and ineligible invitations cannot activate accounts", async () => {
      const expired = createInvitation(studentEmail, Date.now() - 86400001);
      await db.users.update({ where: { id: original.userId }, data: { passwordHash: expired.credential } });
      assert.equal(await service.activate(studentEmail, expired.code, password), false);
      const first = await service.issueCode(admin, student.id, studentEmail);
      assert.ok(first);
      assert.equal(await service.issueCode(admin, student.id, email("other")), null);
      assert.equal(await service.issueCode(admin, student.id, disabledAdmin), null);
      assert.equal(await service.activate(email("other"), first, password), false);
      assert.equal(await service.activate(studentEmail, randomUUID(), password), false);
      assert.equal(await auth.authenticate(studentEmail, first), null);
      await db.student.update({ where: { id: student.id }, data: { status: "SUSPENDED" } });
      assert.equal(await service.issueCode(admin, student.id, studentEmail), null);
      assert.equal(await service.activate(studentEmail, first, password), false);
      await db.student.update({ where: { id: student.id }, data: { status: "ACTIVE" } });
      assert.ok(await service.issueCode(admin, student.id, studentEmail));
      assert.equal(await service.activate(studentEmail, first, password), false);
    });

    await t.test("simultaneous redemption succeeds once and the new password works", async () => {
      const code = await service.issueCode(admin, student.id, studentEmail);
      assert.ok(code);
      assert.equal(await service.activate(studentEmail, code, code), false);
      assert.equal(await service.activate(studentEmail, code, "short"), false);
      const attempts = await Promise.all([service.activate(studentEmail, code, password),
        service.activate(studentEmail.toUpperCase(), code, password)]);
      assert.equal(attempts.filter(Boolean).length, 1);
      assert.equal(await service.activate(studentEmail, code, randomUUID()), false);
      assert.equal(await service.issueCode(admin, student.id, studentEmail), null);
      const login = await auth.authenticate(studentEmail, password);
      assert.equal(login?.user.role, "STUDENT");
      assert.equal(login?.user.id, original.userId);
    });

    await t.test("only active administrators can register, edit official fields or issue codes", async () => {
      for (const actor of [original.userId, lecturer, disabledAdmin, randomUUID()]) {
        const data = form(number("C"), email("unused"));
        await assert.rejects(service.saveRecord(actor, null, data), /active administrator/);
        await assert.rejects(service.saveRecord(actor, version, data), /active administrator/);
        await assert.rejects(service.issueCode(actor, other.id, email("other")), /active administrator/);
      }
      const current = await load();
      const update = form(number("A"), studentEmail);
      update.set("yearOfStudy", "2");
      const record = { id: current.id, updatedAt: current.updatedAt.toISOString() };
      assert.ok((await service.saveRecord(admin, record, update)).ok);
      assert.equal((await service.saveRecord(admin, record, update)).ok, false);
    });

    await t.test("students edit only their own contacts and stale or unauthorized edits fail", async () => {
      const current = await service.ownProfile(original.userId);
      assert.equal(current?.id, student.id);
      const revision = current.updatedAt.toISOString();
      const data = form(second.studentId, email("other"));
      data.set("userId", second.userId);
      data.set("status", "GRADUATED");
      data.set("role", "ADMIN");
      data.set("phoneNumber", "012 3456789");
      data.set("address", "Selangor");
      for (const actor of [admin, lecturer, second.userId]) {
        assert.equal(await service.ownProfile(actor), null);
        assert.ok((await service.saveContact(actor, revision, data)).error);
      }
      const code = await service.issueCode(admin, second.id, email("other"));
      assert.ok(code);
      assert.ok(await service.activate(email("other"), code, randomUUID()));
      assert.equal((await service.ownProfile(second.userId))?.id, second.id);
      assert.equal((await service.saveContact(original.userId, revision, data)).error, "");
      data.set("address", "Stale");
      assert.ok((await service.saveContact(original.userId, revision, data)).error);
      assert.deepEqual(await db.student.findUnique({ where: { id: other.id } }), second);
    });

    await t.test("a new database connection reads the saved profile and authenticates the account", async () => {
      const fresh = connect();
      try {
        const login = await createAuthService(fresh, randomBytes(32)).authenticate(studentEmail, password);
        assert.ok(login);
        assert.equal(login.user.role, "STUDENT");
        const profile = await createStudentService(fresh).ownProfile(login.user.id);
        assert.equal(profile?.studentId, original.studentId);
        assert.equal(profile.status, "ACTIVE");
        assert.equal(profile.yearOfStudy, 2);
        assert.equal(profile.phoneNumber, "012 3456789");
        assert.equal(profile.address, "Selangor");
      } finally {
        await fresh.$disconnect();
      }
    });
  } finally {
    await db.$transaction([
      db.student.deleteMany({ where: { user: { email: { in: addresses } } } }),
      db.users.deleteMany({ where: { email: { in: addresses } } }),
    ]);
  }
});
