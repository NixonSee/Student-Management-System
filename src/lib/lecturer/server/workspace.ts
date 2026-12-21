import "server-only";
import { cache } from "react";
import { requireRole } from "@/lib/auth/server";
import { getLecturerService } from "./index";

// Request-scoped only: never share lecturer data across sessions.
export const getLecturerWorkspace = cache(async () => {
  const user = await requireRole("LECTURER");
  return getLecturerService().getWorkspace(user.id);
});
