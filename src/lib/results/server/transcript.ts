import type { PrismaClient } from "../../../generated/prisma/client";
import type { SessionUser } from "../../auth/service";
import { eligibleSemesters, readStudentRecord } from "./student";
import { renderTranscript } from "./transcript-pdf";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function downloadTranscript(db: PrismaClient, user: Pick<SessionUser, "id" | "role"> | null,
  render = renderTranscript) {
  try {
    // Always read a fresh snapshot, including semesters outside the current screen filter.
    const record = await readStudentRecord(db, user, "transcript");
    if (!record) return new Response("An active student profile is required.", { status: 403, headers });
    const semesters = eligibleSemesters(record);
    if (!semesters.length) return new Response(
      "Your Interim Transcript will be available once an enrolled semester is fully published.",
      { status: 409, headers });
    const { student } = record;
    const pdf = await render(student, semesters.map(({ semester, modules }) => ({
      semester, modules: modules.map(({ code, name, credits, result }) => ({
        code, name, credits, grade: result.grade, point: result.gradePoint.toFixed(2),
      })),
    })));
    const id = student.studentId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
    return new Response(new Uint8Array(pdf), { headers: {
      ...headers, "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${id ? id + "_" : ""}Interim_Transcript.pdf"`,
    } });
  } catch {
    return new Response("Unable to generate your Interim Transcript. Please try again later.", { status: 500, headers });
  }
}
