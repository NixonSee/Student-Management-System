import assert from "node:assert/strict";
import { test } from "node:test";
import { validateStudent } from "../../src/lib/student/validation";
import { contactError, readContact } from "../../src/lib/student/contact";
import { createInvitation, validInvitation } from "../../src/lib/student/invitation";

function registration() {
  const data = new FormData();
  for (const [name, value] of Object.entries({
    firstName: "  Sample ", lastName: "Student", studentId: "sd001", email: "SD001@demo.invalid",
    programme: "Engineering", intake: "2026", yearOfStudy: "2", dateOfBirth: "2004-02-29",
  })) data.set(name, value);
  return data;
}

test("registration normalizes identifiers and ignores submitted roles and status", () => {
  const data = registration();
  data.set("role", "ADMIN");
  data.set("status", "SUSPENDED");
  const result = validateStudent(data, false);
  assert.ok(result.ok);
  assert.equal(result.profile.status, "ACTIVE");
  assert.equal(result.profile.firstName, "Sample");
  assert.equal(result.profile.studentId, "SD001");
  assert.equal(result.email, "sd001@demo.invalid");
  assert.equal(result.profile.yearOfStudy, 2);
  assert.equal(result.profile.address, null);
  assert.equal(Object.hasOwn(result.profile, "role"), false);
  const edit = validateStudent(data, true);
  assert.ok(edit.ok);
  assert.equal(edit.profile.status, "SUSPENDED");
});

test("registration rejects missing required data, invalid years, emails and birth dates", () => {
  for (const key of ["firstName", "lastName", "studentId", "email", "programme", "intake", "yearOfStudy"]) {
    const data = registration();
    data.set(key, " ");
    assert.equal(validateStudent(data, false).ok, false, key);
  }
  for (const [key, value] of [
    ["yearOfStudy", "0"], ["yearOfStudy", "1.5"], ["yearOfStudy", "-1"], ["email", "bad"],
    ["dateOfBirth", "2005-02-29"], ["dateOfBirth", "2999-01-01"], ["gender", "unknown"],
  ]) {
    const data = registration();
    data.set(key, value);
    assert.equal(validateStudent(data, false).ok, false, value);
  }
});

test("student edits only accept the two contact fields, including clearing them", () => {
  const form = registration();
  form.set("userId", "another-user");
  form.set("status", "GRADUATED");
  form.set("address", " Selangor ");
  form.set("phoneNumber", "012 3456789");
  assert.deepEqual(readContact(form), { phoneNumber: "012 3456789", address: "Selangor" });
  assert.equal(contactError(readContact(form)), "");
  form.set("phoneNumber", "invalid");
  assert.ok(contactError(readContact(form)));
  assert.equal(contactError(readContact(new FormData())), "");
});

test("activation is bound to an email, expires after 24 hours and rejects replaced codes", () => {
  const now = Date.UTC(2026, 1, 1);
  const email = "student@demo.invalid";
  const { code, credential } = createInvitation(email, now);
  const next = createInvitation(email, now);
  assert.ok(!credential.includes(code));
  assert.ok(validInvitation(email, code, credential, now));
  assert.ok(!validInvitation("other@demo.invalid", code, credential, now));
  assert.ok(!validInvitation(email, code, next.credential, now));
  assert.ok(!validInvitation(email, code, credential, now + 86400000));
  assert.ok(!validInvitation(email, code, "scrypt-v1", now));
});
