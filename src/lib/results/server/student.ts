import type { Prisma, PrismaClient, Result } from "../../../generated/prisma/client";
import type { SessionUser } from "../../auth/service";
import { gradePercentage, gradingScale, type GradeBand } from "../grading";
import { calculateResult } from "../result-calculation";
import { parseDecimal } from "../validation";

type FinalRow = Pick<Result, "status" | "calculatedAt" | "publishedAt" | "publishedById"
  | "grade" | "outcome" | "finalPercentage">;

type Component = { name: string; score: string; maximum: string; weight: string; contribution: string };
type Published = Omit<GradeBand, "minimum"> & {
  percentage: string;
  publishedAt: Date;
  breakdown: Component[] | null;
};
export type StudentModule = {
  code: string; name: string; credits: number | null; result: Published | null;
};
type Semester = { semester: string; modules: StudentModule[] };
export type StudentRecord = {
  student: { studentId: string; name: string; programme: string; intake: string };
  semesters: Semester[];
};

function publishedResult(row: FinalRow | undefined, registered: Date, now: Date): Published | null {
  if (row?.status !== "PUBLISHED" || !row.publishedById?.trim() || !row.calculatedAt || !row.publishedAt
    || !(registered <= row.calculatedAt && row.calculatedAt <= row.publishedAt && row.publishedAt <= now)) return null;
  const value = parseDecimal(row.finalPercentage);
  if (!value || value.decimalPlaces() > 2) return null;
  const band = gradePercentage(value);
  if (!band.ok || band.value.grade !== row.grade || band.value.outcome !== row.outcome) return null;
  return {
    percentage: value.toFixed(2), grade: row.grade, outcome: row.outcome, publishedAt: row.publishedAt,
    gradePoint: band.value.gradePoint, classification: band.value.classification, breakdown: null,
  };
}

const detailSelect = {
  id: true,
  course: { select: { assessments: {
    orderBy: { name: "asc" },
    select: { id: true, name: true, maxMark: true, weight: true, status: true, releasedAt: true, updatedAt: true },
  } } },
  marks: {
    where: { assessment: { status: "RELEASED" } },
    select: { assessmentId: true, score: true, updatedAt: true },
  },
} satisfies Prisma.EnrolmentsSelect;

type Detail = Prisma.EnrolmentsGetPayload<{ select: typeof detailSelect }>;

// Marks are supporting evidence only. Never substitute a recalculation for the published final.
function breakdown({ course, marks }: Detail, final: Published, calculatedAt: Date): Component[] | null {
  const scores = new Map(marks.map(mark => [mark.assessmentId, mark]));
  if (marks.length !== course.assessments.length || scores.size !== marks.length) return null;
  const inputs = [];
  for (const item of course.assessments) {
    const mark = scores.get(item.id);
    if (item.status !== "RELEASED" || !item.releasedAt || item.releasedAt > calculatedAt
      || item.updatedAt > calculatedAt || mark?.score == null || mark.updatedAt > calculatedAt) return null;
    inputs.push({ name: item.name, score: mark.score, maxMark: item.maxMark, weight: item.weight });
  }
  const check = calculateResult(inputs);
  if (!check.ok || !check.value.finalPercentage.eq(final.percentage)) return null;
  return inputs.map((item, index) => ({
    name: item.name, score: item.score.toString(), maximum: item.maxMark.toString(),
    weight: item.weight.toString(), contribution: check.value.contributions[index].toFixed(2),
  }));
}

const compare = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;

// The caller supplies a verified server session. No browser identifiers enter these queries.
export async function readStudentRecord(db: PrismaClient, actor: Pick<SessionUser, "id" | "role"> | null,
  purpose: "page" | "transcript"): Promise<StudentRecord | null> {
  if (actor?.role !== "STUDENT" || !actor.id.trim()) return null;
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const profile = await tx.student.findUnique({
      where: { userId: actor.id, status: "ACTIVE", user: { role: "STUDENT", status: "ACTIVE" } },
      select: { id: true, studentId: true, firstName: true, lastName: true, programme: true, intake: true },
    });
    if (!profile || !profile.studentId.trim() || !profile.programme.trim()
      || !(profile.firstName.trim() || profile.lastName.trim())) return null;

    // Keep the full roster even if there are no corresponding results.
    const roster = await tx.enrolments.findMany({
      where: { studentId: profile.id },
      select: { id: true, registeredAt: true, course: { select: {
        semester: true, code: true, name: true, credits: true,
      } } },
      orderBy: [{ course: { code: "asc" } }, { course: { groupNumber: "asc" } }],
    });
    const rows = await tx.result.findMany({
      where: { enrolment: { studentId: profile.id }, status: "PUBLISHED" },
      select: { enrolmentId: true, status: true, finalPercentage: true, grade: true, outcome: true,
        publishedAt: true, calculatedAt: true, publishedById: true },
    });
    const byEnrolment = new Map(rows.map(row => [row.enrolmentId, row]));
    const groups = new Map<string, StudentModule[]>();
    const published = new Map<string, { final: Published; calculatedAt: Date }>();
    const now = new Date();
    for (const { id, course, registeredAt } of roster) {
      const { code, name, semester, credits } = course;
      const row = byEnrolment.get(id);
      const result = publishedResult(row, registeredAt, now);
      if (result && row?.calculatedAt) published.set(id, { final: result, calculatedAt: row.calculatedAt });
      const modules = groups.get(semester) ?? [];
      modules.push({ code, name, credits: credits !== null && credits >= 0 ? credits : null, result });
      groups.set(semester, modules);
    }

    if (purpose === "page" && published.size) {
      const details = await tx.enrolments.findMany({
        where: { studentId: profile.id, id: { in: [...published.keys()] } }, select: detailSelect,
      });
      for (const detail of details) {
        const entry = published.get(detail.id);
        if (entry) entry.final.breakdown = breakdown(detail, entry.final, entry.calculatedAt);
      }
    }
    const { studentId, firstName, lastName, programme, intake } = profile;
    return {
      student: { studentId, name: [firstName, lastName].join(" ").trim(), programme, intake },
      semesters: [...groups].sort(([a], [b]) => compare(a, b)).map(([semester, modules]) => ({ semester, modules })),
    };
  }, { isolationLevel: "RepeatableRead" });
}

type PublishedSemester = { semester: string; modules: (StudentModule & { result: Published })[] };

export function eligibleSemesters(record: StudentRecord) {
  return record.semesters.filter((group): group is PublishedSemester =>
    !!group.semester.trim() && group.modules.length > 0
    && group.modules.every(item => item.code.trim() && item.name.trim() && item.result !== null));
}

export function studentDashboard(record: StudentRecord, filter?: string | string[]) {
  const newestFirst = [...record.semesters].reverse();
  const options = newestFirst.map(group => group.semester);
  const selected = typeof filter === "string" && (filter === "all" || options.includes(filter))
    ? filter : options[0] ?? "all";
  const groups = newestFirst.filter(group => selected === "all" || group.semester === selected);
  const modules = groups.flatMap(group => group.modules);
  const results = modules.flatMap(item => item.result ? [item.result] : []);
  const passed = results.filter(result => result.outcome === "PASS").length;
  return {
    options, selected, groups, canDownload: eligibleSemesters(record).length > 0,
    counts: { enrolled: modules.length, published: results.length, passed,
      failed: results.length - passed, pending: modules.length - results.length },
    distribution: gradingScale.map(({ grade }) => ({
      grade, count: results.filter(result => result.grade === grade).length,
    })),
  };
}
