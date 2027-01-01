import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { downloadTranscript } from "@/lib/results/server/transcript";

export const runtime = "nodejs";

// The year is re-validated server-side with ownership and eligibility on every request.
export async function GET(request: Request) {
  const user = await requireRole("STUDENT");
  return downloadTranscript(getPrisma(), user, new URL(request.url).searchParams.get("year"));
}
