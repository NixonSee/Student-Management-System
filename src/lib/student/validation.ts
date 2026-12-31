import { normalizeEmail } from "../auth/service";
import { contactError } from "./contact";
import { genders, statuses, today, type StudentFields } from "./fields";

export function validateStudent(form: FormData, editing: boolean) {
  function read(name: keyof StudentFields) {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  }
  const values: StudentFields = {
    firstName: read("firstName"), lastName: read("lastName"), studentId: read("studentId").toUpperCase(),
    email: read("email"), programme: read("programme"), intake: read("intake"), yearOfStudy: read("yearOfStudy"),
    status: editing ? read("status") : "ACTIVE", gender: read("gender"), dateOfBirth: read("dateOfBirth"),
    phoneNumber: read("phoneNumber"), address: read("address"),
  };
  const fail = (error: string) => ({ ok: false as const, values, error });
  const { firstName, lastName, studentId, programme, intake, phoneNumber, address } = values;
  if (!firstName || !lastName || !studentId || !programme || !intake) {
    return fail("Enter the student’s full name, student ID, programme and intake.");
  }
  if (Object.values(values).some((value) => value.length > 500)) return fail("Use at most 500 characters per field.");
  const invalidContact = contactError({ phoneNumber, address });
  if (invalidContact) return fail(invalidContact);
  const email = normalizeEmail(values.email);
  if (!email) return fail("Enter a valid university email address.");
  const yearOfStudy = Number(values.yearOfStudy);
  if (!/^\d+$/.test(values.yearOfStudy) || yearOfStudy < 1 || yearOfStudy > 2147483647) {
    return fail("Year of study must be a positive whole number.");
  }
  const gender = genders.find((item) => item === values.gender) ?? null;
  const status = statuses.find((item) => item === values.status);
  if (!status || (values.gender && !gender)) return fail("Choose a valid status and gender.");
  const dateOfBirth = values.dateOfBirth ? new Date(values.dateOfBirth) : null;
  if (dateOfBirth && (!Number.isFinite(dateOfBirth.getTime()) || dateOfBirth.getUTCFullYear() < 1 ||
      dateOfBirth.toISOString().slice(0, 10) !== values.dateOfBirth || values.dateOfBirth > today())) {
    return fail("Choose a valid date of birth on or before today.");
  }
  const profile = {
    firstName, lastName, studentId, programme, intake, yearOfStudy, status, gender, dateOfBirth,
    phoneNumber: phoneNumber || null, address: address || null,
  };
  return { ok: true as const, values, email, profile };
}
