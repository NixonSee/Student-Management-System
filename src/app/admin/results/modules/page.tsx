import { redirect } from "next/navigation";

// The module group list was replaced by Examination Results and the Semester Review.
export default function ModuleResults() {
  redirect("/admin/results");
}
