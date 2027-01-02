import type { PrismaClient } from "../../../generated/prisma/client";
import type { SessionUser } from "../../auth/service";
import { readStudentRecord, semesterStandings, transcriptSemesters } from "./student";
import { renderTranscript } from "./transcript-pdf";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

// One Interim Transcript per academic year: only that year's fully published semesters.
export async function downloadTranscript(db: PrismaClient, user: Pick<SessionUser, "id" | "role"> | null,
  requestedYear: unknown, render = renderTranscript) {
  const value = typeof requestedYear === "string" ? requestedYear.trim() : "";
  if (!/^\d{4}$/.test(value)) {
    return new Response("Choose an academic year for your Interim Transcript.", { status: 400, headers });
  }
  const year = Number(value);
  try {
    // Always read a fresh snapshot; ownership, status and eligibility are checked on every request.
    const record = await readStudentRecord(db, user, "transcript");
    if (!record) return new Response("An active or graduated student profile is required.", { status: 403, headers });
    const semesters = transcriptSemesters(record, year);
    if (!semesters.length) return new Response(
      `Your ${value} Interim Transcript will be available once a semester in that academic year is fully published.`,
      { status: 409, headers });
    const { student } = record;
    // Modules come from this year only; the CGPA also counts earlier years' fully published semesters.
    const standings = semesterStandings(record);
    const pdf = await render({ ...student, academicYear: year }, semesters.map(({ semester, modules }) => ({
      semester, standing: standings.get(semester) ?? null, modules: modules.map(({ code, name, credits, result }) => ({
        code, name, credits, grade: result.grade, point: result.gradePoint.toFixed(2),
      })),
    })));
    const id = student.studentId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80);
    return new Response(new Uint8Array(pdf), { headers: {
      ...headers, "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${id ? id + "_" : ""}Interim_Transcript_${year}.pdf"`,
    } });
  } catch {
    return new Response("Unable to generate your Interim Transcript. Please try again later.", { status: 500, headers });
  }
}
