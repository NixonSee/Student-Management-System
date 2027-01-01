import "server-only";
import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { createReadinessService } from "./service";
import type { SearchParams } from "../dashboard";

export async function getResultsDashboardPage(params: SearchParams) {
  const admin = await requireRole("ADMIN");
  return createReadinessService(getPrisma()).getDashboardPage(admin.id, params);
}

export async function getResultsDashboard() {
  const admin = await requireRole("ADMIN");
  return createReadinessService(getPrisma()).getDashboard(admin.id);
}

export async function getSemesterResultsPage(params: SearchParams) {
  const admin = await requireRole("ADMIN");
  return createReadinessService(getPrisma()).getCohortBoard(admin.id, params);
}

export async function getSemesterReview(params: SearchParams) {
  const admin = await requireRole("ADMIN");
  return createReadinessService(getPrisma()).getCohortSemester(admin.id, params);
}

export async function getOfferingReadiness(courseId: string) {
  const admin = await requireRole("ADMIN");
  return createReadinessService(getPrisma()).getOffering(admin.id, courseId);
}
