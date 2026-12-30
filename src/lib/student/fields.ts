import { Gender, StudentStatus } from "../../generated/prisma/enums";

export const statuses = Object.values(StudentStatus);
export const genders = Object.values(Gender);
export const statusLabels = {
  ACTIVE: "Active", INACTIVE: "Inactive", GRADUATED: "Graduated", SUSPENDED: "Suspended",
};
export const genderLabels = {
  MALE: "Male", FEMALE: "Female", OTHER: "Other", PREFER_NOT_TO_SAY: "Prefer not to say",
};

export function today() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kuala_Lumpur" });
}

export type StudentFields = {
  firstName: string;
  lastName: string;
  studentId: string;
  email: string;
  programme: string;
  intake: string;
  yearOfStudy: string;
  status: string;
  gender: string;
  dateOfBirth: string;
  phoneNumber: string;
  address: string;
};
