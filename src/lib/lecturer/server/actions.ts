"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/server";
import { getLecturerService } from "./index";
import { LecturerServiceError } from "./service";
import type { AssessmentInput } from "../assessment-validation";
import type { MarkAction } from "../mark-workflow";
import type { MarkEntries } from "../types";

export async function createAssessmentAction(courseId: string, input: AssessmentInput) {
  const user = await requireRole("LECTURER");
  try {
    await getLecturerService().createAssessment(user.id, courseId, input);
  } catch (error) {
    return { ok: false as const, error: error instanceof LecturerServiceError ? error.message : "Unable to create assessment. Refresh and try again." };
  }
  revalidatePath("/lecturer/marks", "layout");
  return { ok: true as const };
}

export async function changeMarksAction(courseId: string, assessmentId: string, action: MarkAction, entries: MarkEntries) {
  const user = await requireRole("LECTURER");
  try {
    await getLecturerService().changeMarks(user.id, courseId, assessmentId, action, entries);
  } catch (error) {
    return { ok: false as const, error: error instanceof LecturerServiceError ? error.message : "Unable to update marks. Refresh and check the saved records." };
  }
  revalidatePath("/lecturer/marks", "layout");
  return { ok: true as const };
}
