import test from "node:test";
import assert from "node:assert/strict";
import { extractText } from "unpdf";
import { downloadTranscript } from "../../src/lib/results/server/transcript";
import { renderTranscript } from "../../src/lib/results/server/transcript-pdf";
import { academicStanding } from "../../src/lib/results/gpa";
import { readStudentRecord, studentResults } from "../../src/lib/results/server/student";
import { actor, fixture, offering, other, result } from "./student-fixture";

async function readPdf(response: Response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "application/pdf");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
  const { text } = await extractText(bytes, { mergePages: true });
  return text.replace(/\s+/g, " ");
}

test("the attachment includes the full eligible semester, including failure, without any partial semester", async () => {
  const f = fixture();
  const record = await readStudentRecord(f.db, actor, "page");
  assert.ok(record);
  assert.equal(studentResults(record, "2024").transcript.canDownload, true);
  const response = await downloadTranscript(f.db, actor, "2024", async (student, sections) => {
    assert.equal(f.inTransaction(), false);
    return renderTranscript(student, sections, new Date("2024-12-31T19:00:00Z"));
  });
  assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="S001_Interim_Transcript_2024.pdf"');
  const text = await readPdf(response);
  assert.match(text, /ABC University.*INTERIM TRANSCRIPT.*1 January 2025 MYT/);
  assert.match(text, /Zoë García.*S001.*Software Systems.*Spring.*Academic year 2024/);
  assert.match(text, /fully published semesters of academic year 2024 only/);
  assert.match(text, /2024-S1.*MOD-01 Web Development 4 A 3.70.*Computer Networks 3 D 1.70/);
  // (4 x 3.70 + 3 x 1.70) / 7 = 2.84, including the published failure.
  assert.match(text, /Semester credits 7 Semester GPA 2\.84 Cumulative credits 7 CGPA 2\.84/);
  assert.match(text, /CGPA includes all fully published semesters to date, including earlier years/);
  assert.match(text, /Page 1 of 1/);
  assert.doesNotMatch(text, /2024-S2|Artificial|Analytics|Cybersecurity|Other private|Assignment|Quiz|DRAFT|profile-|private-|96\.81/);
  assert.equal(f.detailReads.length, 1);
});

test("independent downloads enforce ownership, retain a zero grade and never invent unknown credit totals", async () => {
  const f = fixture();
  const text = await readPdf(await downloadTranscript(f.db, other, "2024"));
  assert.match(text, /S002.*Other private module.*F- 0.00/);
  assert.match(text, /Semester credits — Semester GPA — Cumulative credits — CGPA — — Not available: valid module credit hours/);
  assert.doesNotMatch(text, /S001|Web Development|Semester credits \d|GPA \d/);
  assert.deepEqual(f.detailReads, []);
});

test("every request checks for an active student, including direct requests", async () => {
  const f = fixture();
  for (const user of [null, { ...actor, role: "ADMIN" as const }, { ...actor, role: "LECTURER" as const },
    { ...actor, id: "unknown" }]) {
    assert.equal((await downloadTranscript(f.db, user, "2024")).status, 403);
  }
  for (const status of ["SUSPENDED", "INACTIVE"]) {
    f.profiles[0].status = status;
    assert.equal((await downloadTranscript(f.db, actor, "2024")).status, 403);
  }
  f.profiles[0].status = "GRADUATED";
  f.profiles[0].user.status = "DISABLED";
  assert.equal((await downloadTranscript(f.db, actor, "2024")).status, 403);
  f.profiles[0].user.status = "ACTIVE";
  assert.equal((await downloadTranscript(f.db, actor, "2024")).status, 200);
});

test("fresh eligibility is checked after the page loads and unavailable downloads never render", async () => {
  const f = fixture();
  const record = await readStudentRecord(f.db, actor, "page");
  assert.ok(record && studentResults(record).transcript.canDownload);
  f.rows[1].status = "DRAFT";
  for (const remaining of [8, 2, 0]) {
    f.roster.length = remaining;
    const response = await downloadTranscript(f.db, actor, "2024", async () => { throw Error("must not render"); });
    assert.equal(response.status, 409);
    assert.match(await response.text(), /fully published/);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.ok(!response.headers.has("Content-Disposition"));
  }
});

test("all complete semesters of the year appear in order and the filename is sanitised", async () => {
  const f = fixture();
  f.roster.length = 4;
  f.roster.reverse();
  f.profiles[0].studentId = 'S/001"\r\n';
  const response = await downloadTranscript(f.db, actor, "2024");
  assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="S001_Interim_Transcript_2024.pdf"');
  const text = await readPdf(response);
  assert.match(text, /2024-S1.*Computer Networks.*Semester GPA 2\.84.*2024-S2.*Artificial Intelligence/);
  // 2024-S2 has no recorded credit hours: its GPA and every later CGPA are unavailable.
  assert.match(text, /2024-S2.*Semester credits — Semester GPA — Cumulative credits — CGPA —/);
  assert.equal(text.match(/Semester credits/g)?.length, 2);
});

test("generation errors expose no exception details", async () => {
  const response = await downloadTranscript(fixture().db, actor, "2024", async () => { throw Error("private detail"); });
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /private detail/);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});

test("a draft-only semester becomes eligible on publication, without reusing earlier data", async () => {
  const f = fixture();
  f.roster.splice(0, 4);
  f.roster.length = 1;
  assert.equal((await downloadTranscript(f.db, actor, "2024")).status, 409);
  f.rows[4].status = "PUBLISHED";
  const text = await readPdf(await downloadTranscript(f.db, actor, "2024"));
  assert.match(text, /2024-S2.*Cybersecurity/);
  assert.doesNotMatch(text, /Semester credits \d|GPA \d|96\.81|private-remark/);
});

test("a malformed profile or inconsistent final cannot produce a transcript", async () => {
  const f = fixture();
  f.rows[0].grade = "D";
  assert.equal((await downloadTranscript(f.db, actor, "2024")).status, 409);
  f.rows[0].grade = "A";
  f.profiles[0].studentId = " ";
  assert.equal((await downloadTranscript(f.db, actor, "2024")).status, 403);
});

test("long names and oversized rows paginate with repeated headers, selectable content and footers", async () => {
  const student = { name: "Žaneta ".repeat(45) + "EndName", programme: "Systems ".repeat(48) + "EndProgramme",
    studentId: "S999", intake: "Spring" };
  const modules = Array.from({ length: 52 }, (_, i) => ({
    code: "LONG-" + i, name: (i === 21 ? "Extended ".repeat(350) : "Advanced ".repeat(10)) + "ModuleEnd" + i,
    credits: 3, grade: "A", point: "3.70",
  }));
  const [standing] = academicStanding([{ semester: "2024-S1", modules: modules.map(() => ({ credits: 3, gradePoint: 3.7 })) }]);
  const bytes = await renderTranscript(student, [{ semester: "2024-S1", standing, modules }]);
  const { totalPages, text } = await extractText(new Uint8Array(bytes));
  assert.ok(totalPages >= 4);
  for (const [i, page] of text.entries()) {
    assert.match(page.replace(/\s+/g, " "), /2024-S1.*Code.*Module.*Credits.*Grade.*Point/);
    assert.ok(page.includes(`Page ${i + 1} of ${totalPages}`));
  }
  const content = text.join(" ");
  assert.match(content.replace(/\s+/g, " "), /EndName.*EndProgramme/);
  // The summary stays on the page of the final module row.
  assert.match(text.at(-1)!.replace(/\s+/g, " "), /ModuleEnd51 Semester credits 156 Semester GPA 3\.70 Cumulative credits 156 CGPA 3\.70/);
  assert.equal(content.match(/ModuleEnd\d+/g)?.length, modules.length);
});

test("each academic year has its own transcript and other years never leak in", async () => {
  const f = fixture();
  f.roster.push(offering("10", "2025-S1", "Machine Learning", 4), offering("11", "2025-S2", "Cloud Computing", 4),
    offering("12", "Summer 2024", "Field Study"));
  f.rows.push(result("10", 78, "A"), result("11", 25, "F", "FAIL"), result("12", 65, "B"));
  const y2025 = await readPdf(await downloadTranscript(f.db, actor, "2025"));
  assert.match(y2025, /Academic year 2025.*2025-S1.*Machine Learning 4 A 3.70.*2025-S2.*Cloud Computing 4 F 1.00/);
  assert.doesNotMatch(y2025, /2024-S|Web Development|Field Study|Summer/);
  // Only 2025 modules are listed, but the CGPA also counts the fully published 2024-S1 (7 credits, 19.90 points).
  assert.match(y2025, /2025-S1.*Semester credits 4 Semester GPA 3\.70 Cumulative credits 11 CGPA 3\.15.*2025-S2.*Semester credits 4 Semester GPA 1\.00 Cumulative credits 15 CGPA 2\.58/);
  const y2024 = await readPdf(await downloadTranscript(f.db, actor, "2024"));
  assert.match(y2024, /Academic year 2024.*2024-S1.*Web Development/);
  assert.doesNotMatch(y2024, /2024-S2|2025|Machine Learning|Field Study|Artificial/);
});

test("missing, malformed, unknown and unmapped years are rejected before any data is read", async () => {
  const f = fixture();
  let reads = 0;
  const transaction = f.db.$transaction.bind(f.db);
  Object.assign(f.db, { $transaction: (...args: Parameters<typeof transaction>) => (reads++, transaction(...args)) });
  for (const year of [null, undefined, "", "24", "2024-S1", "2024.0", "-2024", "20245", "other", "all", "１２３４",
    " 2024x", ["2024"], 2024]) {
    const response = await downloadTranscript(f.db, actor, year, async () => { throw Error("must not render"); });
    assert.equal(response.status, 400);
    assert.match(await response.text(), /Choose an academic year/);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  }
  assert.equal(reads, 0);
  for (const year of ["2023", "2099", "0000"]) {
    const response = await downloadTranscript(f.db, actor, year, async () => { throw Error("must not render"); });
    assert.equal(response.status, 409);
    assert.match(await response.text(), new RegExp(`Your ${year} Interim Transcript will be available`));
  }
  // Another student's year is never reachable: only the session's own record is read.
  f.roster.push(offering("20", "2030-S1", "Private module", null, "profile-B"));
  f.rows.push(result("20", 90, "A+"));
  assert.equal((await downloadTranscript(f.db, actor, "2030")).status, 409);
});
