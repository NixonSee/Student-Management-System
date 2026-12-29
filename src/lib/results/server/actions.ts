"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { DraftError } from "../drafts";
import type { DraftOperation } from "../readiness";
import { saveDrafts } from "./drafts";
import { ReadinessServiceError } from "./service";

export async function saveDraftResultsAction(courseId: string, operation: DraftOperation, version: string) {
  const admin = await requireRole("ADMIN");
  let saved;
  try {
    saved = await saveDrafts(getPrisma(), admin.id, courseId, operation, version);
  } catch (error) {
    return { ok: false, message: error instanceof DraftError || error instanceof ReadinessServiceError
      ? error.message : "Unable to confirm the draft results. Refresh and check the offering before trying again." };
  }
  revalidatePath("/admin/results", "layout");
  const students = `${saved.total} enrolled student${saved.total === 1 ? "" : "s"}`;
  const message = operation === "generate" ? `Generated draft results for ${students}.`
    : saved.changed ? `Recalculated results for ${students}. Updated ${saved.changed} draft${saved.changed === 1 ? "" : "s"}.`
    : `Checked ${students}. All draft results are already current.`;
  return { ok: true, message };
}
