import { readFileSync } from "node:fs";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import type { SemesterStanding } from "../gpa";
import { gradingScale } from "../grading";
import type { StudentRecord } from "./student";

type Section = {
  semester: string;
  // Calculated by the shared GPA service; the renderer only lays the values out.
  standing?: SemesterStanding | null;
  modules: { code: string; name: string; credits: number | null; grade: string; point: string }[];
};

const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "long", year: "numeric",
});
const ink = "#1c252c", muted = "#52616a", border = "#cfd6da";
const left = 44, right = 551, top = 106, bottom = 764, leading = 14;

export function renderTranscript(student: StudentRecord["student"] & { academicYear?: number }, sections: Section[], now = new Date()) {
  return new Promise<Buffer>((resolve, reject) => {
    if (!sections.length || sections.some(group => !group.modules.length)) throw Error("No complete semester");
    const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, autoFirstPage: false,
      info: { Title: "Interim Transcript", Author: "ABC University" } });
    const chunks: Buffer[] = [];
    doc.on("data", chunk => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.registerFont("Body", readFileSync(join(process.cwd(), "src/lib/results/server/fonts/NotoSans-Regular.ttf")));

    let y = top;
    function text(value: string, x: number, at: number, size = 9, colour = ink, bold = false) {
      doc.font(bold ? "Helvetica-Bold" : "Body").fontSize(size).fillColor(colour)
        .text(value, x, at, { lineBreak: false });
    }
    function rule(at: number) {
      doc.moveTo(left, at).lineTo(right, at).lineWidth(0.6).strokeColor(border).stroke();
    }
    function page() {
      doc.addPage();
      doc.save().translate(left, 38).scale(0.68);
      doc.path("M24 1L46 7V24C46 38 37 47 24 53C11 47 2 38 2 24V7Z").fill(ink);
      doc.path("M24 8L35 28L29 29L24 18L19 29L13 28Z M9 30Q18 30 23 34V39Q17 35 9 35Z M39 30Q30 30 25 34V39Q31 35 39 35Z").fill("white");
      doc.restore();
      text("ABC University", 86, 40, 16, ink, true);
      text("Student Management System", 86, 59, 9, muted);
      text("INTERIM TRANSCRIPT", 385, 42, 14, ink, true);
      text("Generated " + date.format(now) + " MYT", 385, 59, 9, muted);
      rule(89);
      y = top;
    }

    // Measure in the embedded font. Split even unbroken identifiers and very long module names.
    function lines(value: string, width: number) {
      doc.font("Body").fontSize(9);
      const wrapped: string[] = [];
      let line = "";
      for (const word of value.normalize().trim().split(/\s+/)) {
        const candidate = line ? line + " " + word : word;
        if (doc.widthOfString(candidate) <= width) {
          line = candidate;
          continue;
        }
        if (line) wrapped.push(line);
        line = "";
        for (const char of word) {
          if (doc.widthOfString(line + char) > width) {
            wrapped.push(line);
            line = "";
          }
          line += char;
        }
      }
      return [...wrapped, line];
    }

    page();
    const year = student.academicYear ? String(student.academicYear) : "";
    for (const [label, value] of [["Name", student.name], ["Student ID", student.studentId],
      ["Programme", student.programme], ["Intake", student.intake], ["Academic year", year]]) {
      if (!value) continue;
      const parts = lines(value, 405);
      if (y + parts.length * leading > bottom) page();
      text(label, left, y + 3, 9, muted, true);
      for (const part of parts) {
        if (y + leading > bottom) page();
        text(part, 146, y);
        y += leading;
      }
      y += 5;
    }
    y += 17;

    for (const { semester, standing, modules } of sections) {
      const title = lines(semester, 402);
      const headerHeight = 37 + leading * title.length;
      const summary = standing ? [
        ["Semester credits", standing.credits?.toString(), "Semester GPA", standing.gpa],
        ["Cumulative credits", standing.cumulativeCredits?.toString(), "CGPA", standing.cgpa],
      ] : [];
      const unavailable = summary.some(row => row[1] == null || row[3] == null);
      const summaryHeight = summary.length ? 38 + (unavailable ? 14 : 0) : 0;
      const columns = [52, 157, 390, 451, 500];
      function tableHeader() {
        text("Semester", left, y + 2, 11, ink, true);
        title.forEach((line, i) => text(line, 113, y + leading * i));
        y += leading * title.length + 9;
        doc.rect(left, y, right - left, 23).fill("#e9edef");
        ["Code", "Module", "Credits", "Grade", "Point"].forEach((label, i) =>
          text(label, columns[i], y + 8, 9, ink, true));
        y += 23;
      }

      for (const [index, item] of modules.entries()) {
        const cells = [lines(item.code, 99), lines(item.name, 222), [item.credits?.toString() ?? "—"],
          [item.grade], [item.point]];
        const height = Math.max(...cells.map(cell => cell.length));
        // Keep the semester summary on the same page as the last module row.
        const reserve = index === modules.length - 1 ? summaryHeight : 0;
        const space = Math.min(height * leading + 12 + reserve, bottom - top - headerHeight);
        if (space < leading + 12) throw Error("Invalid semester heading");
        if (index === 0 || y + space > bottom) {
          if (y + headerHeight + space > bottom) page();
          tableHeader();
        }

        // Keep normal rows together and continue oversized rows under a repeated heading.
        y += 6;
        for (let line = 0; line < height; line++) {
          if (y + leading + 6 + (line === height - 1 ? reserve : 0) > bottom) {
            page();
            tableHeader();
            y += 6;
          }
          cells.forEach((cell, i) => {
            if (cell[line]) text(cell[line], columns[i], y);
          });
          y += leading;
        }
        y += 6;
        rule(y);
      }
      // Credits under the Credits column, averages under the Point column.
      summary.forEach(([label, value, average, point], row) => {
        const at = y + row * 14;
        text(label!, 272, at + 9, 9, ink, true);
        text(value ?? "—", 390, at + 7);
        text(average!, 420, at + 9, 9, ink, true);
        text(point ?? "—", 500, at + 7);
      });
      if (unavailable) text("— Not available: valid module credit hours are required.", 272, y + 37, 8, muted);
      y += summaryHeight + 24;
    }

    if (y + 59 <= bottom) {
      text("Grade points", left, y, 10, ink, true);
      gradingScale.forEach(({ grade, gradePoint }, index) => {
        const x = left + index * 46;
        text(grade, x, y + 20, 9, muted, true);
        text(gradePoint.toFixed(2), x, y + 33);
      });
    }
    const { count } = doc.bufferedPageRange();
    const cumulative = sections.some(section => section.standing);
    for (let i = 0; i < count; i++) {
      doc.switchToPage(i);
      rule(782);
      text(year ? `This transcript includes fully published semesters of academic year ${year} only.`
        : "This transcript includes fully published semesters only.", left, 794, 9, muted);
      if (cumulative) text("GPA and CGPA are credit-weighted. CGPA includes all fully published semesters to date, including earlier years.",
        left, 807, 8, muted);
      text(`Page ${i + 1} of ${count}`, 481, 794, 9, muted);
    }
    doc.end();
  });
}
