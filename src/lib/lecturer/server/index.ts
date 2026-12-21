// Only server components/actions may import this entry point.
import "server-only";
import { getPrisma } from "@/lib/db/prisma";
import { createLecturerService } from "./service";

export function getLecturerService() {
  return createLecturerService(getPrisma());
}
