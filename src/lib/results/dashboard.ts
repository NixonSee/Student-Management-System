import type { OfferingStatus, OfferingSummary } from "./readiness";

export const statusLabels = { BLOCKED: "Blocked", READY: "Ready", DRAFT: "Draft", PUBLISHED: "Published" } as const;
export const pageSizes = [10, 25, 50];
export type SearchParams = Record<string, string | string[] | undefined>;
export type Lecturer = { id: string; name: string };
export type CatalogEntry = Pick<OfferingSummary, "id" | "name" | "code" | "semester" | "groupNumber"> & { lecturers: Lecturer[] };
export type DashboardFilters = {
  semester: string; q: string; group: string; lecturer: string; status: OfferingStatus | ""; page: number; size: number;
};

export function normalizeSearch(text: string) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

export function readFilters(params: SearchParams): DashboardFilters {
  const field = (key: string) => {
    const value = params[key];
    return typeof value === "string" && value.length <= 200 ? value.trim() : "";
  };
  const status = field("status");
  const page = Number(field("page"));
  const size = Number(field("size"));
  return {
    semester: field("semester"), q: field("q").replace(/\s+/g, " "), group: field("group"), lecturer: field("lecturer"),
    status: Object.hasOwn(statusLabels, status) ? status as OfferingStatus : "",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    size: pageSizes.includes(size) ? size : 10,
  };
}

// Rebuild a local URL from known fields. Never accept a return URL from the browser.
export function resultsHref(filters: DashboardFilters, courseId?: string) {
  const params = new URLSearchParams();
  for (const key of ["semester", "q", "group", "lecturer", "status"] as const) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (filters.size !== 10) params.set("size", String(filters.size));
  if (filters.page > 1) params.set("page", String(filters.page));
  const path = courseId ? "/admin/results/" + encodeURIComponent(courseId) : "/admin/results/modules";
  return params.size ? path + "?" + params : path;
}

const compare = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;

export function filterCatalog(entries: CatalogEntry[], params: SearchParams) {
  const semesters = [...new Set(entries.map((row) => row.semester))].sort((a, b) => compare(b, a));
  const groups = [...new Set(entries.map((row) => row.groupNumber))].sort((a, b) => a - b).map(String);
  const byId = new Map(entries.flatMap((row) => row.lecturers).map((person) => [person.id, person]));
  const lecturers = [...byId.values()].sort((a, b) => compare(a.name, b.name) || compare(a.id, b.id));
  const filters = readFilters(params);
  if (filters.semester !== "all" && !semesters.includes(filters.semester)) filters.semester = semesters[0] ?? "all";
  if (!groups.includes(filters.group)) filters.group = "";
  if (!byId.has(filters.lecturer)) filters.lecturer = "";
  const query = normalizeSearch(filters.q);
  const matched = entries.filter((entry) =>
    (filters.semester === "all" || entry.semester === filters.semester)
    && (!filters.group || String(entry.groupNumber) === filters.group)
    && (!filters.lecturer || entry.lecturers.some((person) => person.id === filters.lecturer))
    && (!query || [entry.code, entry.name, ...entry.lecturers.map((person) => person.name)]
      .some((text) => normalizeSearch(text).includes(query)))
  ).sort((a, b) => compare(b.semester, a.semester) || compare(a.code, b.code)
    || a.groupNumber - b.groupNumber || a.id.localeCompare(b.id));
  return { filters, options: { semesters, groups, lecturers }, matched };
}

export function pageRange(total: number, requested: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, requested));
  const offset = (page - 1) * size;
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  return {
    total, page, pages, offset, end: Math.min(total, offset + size),
    numbers: Array.from({ length: Math.min(5, pages) }, (_, index) => start + index),
  };
}

// Status is derived from the entire matching set. Apply its filter only after counting.
export function dashboardPage(catalog: ReturnType<typeof filterCatalog>, summaries: OfferingSummary[]) {
  const { options, filters, matched } = catalog;
  const byId = new Map(summaries.map((row) => [row.id, row]));
  const counts = { total: matched.length, BLOCKED: 0, READY: 0, DRAFT: 0, PUBLISHED: 0 };
  const filtered = matched.filter((entry) => {
    const summary = byId.get(entry.id);
    if (!summary) throw new Error("Module summary unavailable.");
    counts[summary.status]++;
    return !filters.status || summary.status === filters.status;
  });
  const range = pageRange(filtered.length, filters.page, filters.size);
  const rows = filtered.slice(range.offset, range.end).map((entry) => ({
    ...byId.get(entry.id)!, lecturers: entry.lecturers.map((person) => person.name),
  }));
  return { filters: { ...filters, page: range.page }, options, range, counts, rows };
}

export type DashboardPage = ReturnType<typeof dashboardPage>;
