import { requireRole } from "@/lib/auth/server";
import { getPrisma } from "@/lib/db/prisma";
import { downloadTranscript } from "@/lib/results/server/transcript";

export const runtime = "nodejs";

export async function GET() {
  const user = await requireRole("STUDENT");
  return downloadTranscript(getPrisma(), user);
}
