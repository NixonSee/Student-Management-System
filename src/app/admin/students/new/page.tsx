import { requireRole } from "@/lib/auth/server";
import StudentForm from "../StudentForm";

export default async function RegisterStudentPage() {
  await requireRole("ADMIN");
  return <StudentForm />;
}
