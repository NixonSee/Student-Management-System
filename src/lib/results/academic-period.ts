// Academic periods come only from the agreed semester label format, YYYY-S1 or
// YYYY-S2. Any other label stays unmapped. Year of study is never inferred.
export type AcademicPeriod = { label: string; year: number; term: 1 | 2 };

const pattern = /^(\d{4})-S([12])$/;
const collate = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;

export function parseSemester(label: string): AcademicPeriod | null {
  if (typeof label !== "string") return null;
  const text = label.trim();
  const match = pattern.exec(text);
  return match ? { label: text, year: Number(match[1]), term: match[2] === "1" ? 1 : 2 } : null;
}

// Mapped labels first, oldest to newest. Unmapped labels follow in collated order.
export function compareSemesters(a: string, b: string) {
  const left = parseSemester(a);
  const right = parseSemester(b);
  if (left && right) return left.year - right.year || left.term - right.term;
  if (left || right) return left ? -1 : 1;
  return collate(a.trim(), b.trim()) || (a < b ? -1 : a > b ? 1 : 0);
}

export function groupByAcademicYear(labels: readonly string[]) {
  const years = new Map<number, AcademicPeriod[]>();
  const unmapped = new Set<string>();
  for (const label of new Set(labels.map((item) => item.trim()))) {
    const period = parseSemester(label);
    if (!period) {
      if (label) unmapped.add(label);
      continue;
    }
    const group = years.get(period.year) ?? [];
    group.push(period);
    years.set(period.year, group);
  }
  return {
    years: [...years].sort(([a], [b]) => a - b).map(([year, semesters]) => ({
      year, semesters: semesters.sort((a, b) => a.term - b.term),
    })),
    unmapped: [...unmapped].sort(compareSemesters),
  };
}
