import test from "node:test";
import assert from "node:assert/strict";
import { extractText } from "unpdf";
import { downloadTranscript } from "../../src/lib/results/server/transcript";
import { renderTranscript } from "../../src/lib/results/server/transcript-pdf";
import { readStudentRecord, studentDashboard } from "../../src/lib/results/server/student";
import { actor, fixture, other } from "./student-fixture";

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
  assert.equal(studentDashboard(record, "2024-S2").canDownload, true);
  const response = await downloadTranscript(f.db, actor, async (student, sections) => {
    assert.equal(f.inTransaction(), false);
    return renderTranscript(student, sections, new Date("2024-12-31T19:00:00Z"));
  });
  assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="S001_Interim_Transcript.pdf"');
  const text = await readPdf(response);
  assert.match(text, /ABC University.*INTERIM TRANSCRIPT.*1 January 2025 MYT/);
  assert.match(text, /Zoë García.*S001.*Software Systems.*Spring/);
  assert.match(text, /2024-S1.*MOD-01 Web Development 4 A 3.70.*Computer Networks 3 D 1.70/);
  assert.match(text, /Semester credits 7/);
  assert.match(text, /Page 1 of 1/);
  assert.doesNotMatch(text, /2024-S2|Artificial|Analytics|Cybersecurity|Other private|Assignment|Quiz|DRAFT|profile-|private-|96\.81/);
  assert.equal(f.detailReads.length, 1);
});

test("independent downloads enforce ownership, retain a zero grade and omit unknown credit totals", async () => {
  const f = fixture();
  const text = await readPdf(await downloadTranscript(f.db, other));
  assert.match(text, /S002.*Other private module.*F- 0.00/);
  assert.doesNotMatch(text, /S001|Web Development|Semester credits/);
  assert.deepEqual(f.detailReads, []);
});

test("every request checks for an active student, including direct requests", async () => {
  const f = fixture();
  for (const user of [null, { ...actor, role: "ADMIN" as const }, { ...actor, role: "LECTURER" as const },
    { ...actor, id: "unknown" }]) {
    assert.equal((await downloadTranscript(f.db, user)).status, 403);
  }
  f.profiles[0].status = "SUSPENDED";
  assert.equal((await downloadTranscript(f.db, actor)).status, 403);
});

test("fresh eligibility is checked after the page loads and unavailable downloads never render", async () => {
  const f = fixture();
  const record = await readStudentRecord(f.db, actor, "page");
  assert.ok(record && studentDashboard(record).canDownload);
  f.rows[1].status = "DRAFT";
  for (const remaining of [8, 2, 0]) {
    f.roster.length = remaining;
    const response = await downloadTranscript(f.db, actor, async () => { throw Error("must not render"); });
    assert.equal(response.status, 409);
    assert.match(await response.text(), /fully published/);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.ok(!response.headers.has("Content-Disposition"));
  }
});

test("all complete semesters appear chronologically and the filename is sanitised", async () => {
  const f = fixture();
  f.roster.length = 4;
  f.roster.reverse();
  f.profiles[0].studentId = 'S/001"\r\n';
  const response = await downloadTranscript(f.db, actor);
  assert.equal(response.headers.get("Content-Disposition"), 'attachment; filename="S001_Interim_Transcript.pdf"');
  const text = await readPdf(response);
  assert.match(text, /2024-S1.*Computer Networks.*2024-S2.*Artificial Intelligence/);
  assert.equal(text.match(/Semester credits/g)?.length, 1);
});

test("generation errors expose no exception details", async () => {
  const response = await downloadTranscript(fixture().db, actor, async () => { throw Error("private detail"); });
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /private detail/);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});

test("a draft-only semester becomes eligible on publication, without reusing earlier data", async () => {
  const f = fixture();
  f.roster.splice(0, 4);
  f.roster.length = 1;
  assert.equal((await downloadTranscript(f.db, actor)).status, 409);
  f.rows[4].status = "PUBLISHED";
  const text = await readPdf(await downloadTranscript(f.db, actor));
  assert.match(text, /2024-S2.*Cybersecurity/);
  assert.doesNotMatch(text, /Semester credits|96\.81|private-remark/);
});

test("a malformed profile or inconsistent final cannot produce a transcript", async () => {
  const f = fixture();
  f.rows[0].grade = "D";
  assert.equal((await downloadTranscript(f.db, actor)).status, 409);
  f.rows[0].grade = "A";
  f.profiles[0].studentId = " ";
  assert.equal((await downloadTranscript(f.db, actor)).status, 403);
});

test("long names and oversized rows paginate with repeated headers, selectable content and footers", async () => {
  const student = { name: "Žaneta ".repeat(45) + "EndName", programme: "Systems ".repeat(48) + "EndProgramme",
    studentId: "S999", intake: "Spring" };
  const modules = Array.from({ length: 52 }, (_, i) => ({
    code: "LONG-" + i, name: (i === 21 ? "Extended ".repeat(350) : "Advanced ".repeat(10)) + "ModuleEnd" + i,
    credits: 3, grade: "A", point: "3.70",
  }));
  const bytes = await renderTranscript(student, [{ semester: "2024-S1", modules }]);
  const { totalPages, text } = await extractText(new Uint8Array(bytes));
  assert.ok(totalPages >= 4);
  for (const [i, page] of text.entries()) {
    assert.match(page.replace(/\s+/g, " "), /2024-S1.*Code.*Module.*Credits.*Grade.*Point/);
    assert.ok(page.includes(`Page ${i + 1} of ${totalPages}`));
  }
  const content = text.join(" ");
  assert.match(content.replace(/\s+/g, " "), /EndName.*EndProgramme/);
  assert.match(content, /Semester credits\s+156/);
  assert.equal(content.match(/ModuleEnd\d+/g)?.length, modules.length);
});
