import type { CohortKey } from "./cohort";
import { pageSizes, type SearchParams } from "./dashboard";

// Examination Results filters and links. No server or database dependencies, so
// client components may import this module.
export type CohortStatusFilter = "" | "READY" | "BLOCKED" | "PUBLISHED" | "PARTIAL";
export type CohortFilters = {
  semester: string; q: string; programme: string; intake: string; status: CohortStatusFilter; page: number; size: number;
};
export type ReviewTab = "progress" | "students";
// The Examination Results state carried through Semester Review and module review.
export type ReviewNav = { tab: ReviewTab; board: string };

export const cohortForm = "semester-filters";
export const cohortStatusLabels = {
  READY: "Ready to publish", BLOCKED: "Blocked", PARTIAL: "Partially published", PUBLISHED: "Published",
} as const;

function text(value: unknown, limit = 200) {
  return typeof value === "string" && value.length <= limit ? value.trim() : "";
}

function field(params: SearchParams, key: string) {
  return text(params[key]);
}

function readStatus(value: string): CohortStatusFilter {
  return Object.hasOwn(cohortStatusLabels, value) ? value as CohortStatusFilter : "";
}

function readNumber(value: string, allowed?: readonly number[]) {
  const number = Number(value);
  if (allowed) return allowed.includes(number) ? number : undefined;
  return Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

export function readCohortFilters(params: SearchParams, semesters: readonly string[]): CohortFilters {
  const requested = field(params, "semester");
  return {
    semester: requested === "all" || semesters.includes(requested) ? requested : semesters[0] ?? "all",
    q: field(params, "q").replace(/\s+/g, " "), programme: field(params, "programme"), intake: field(params, "intake"),
    status: readStatus(field(params, "status")),
    page: readNumber(field(params, "page")) ?? 1,
    size: readNumber(field(params, "size"), pageSizes) ?? 10,
  };
}

export function readCohortKey(params: SearchParams): CohortKey | null {
  const key = { programme: field(params, "programme"), intake: field(params, "intake"), semester: field(params, "semester") };
  return key.programme && key.intake && key.semester ? key : null;
}

// Links are rebuilt from known fields only. A browser-supplied return URL is never used.
export function cohortsHref(filters: Partial<CohortFilters>) {
  const query = boardParam(filters);
  return query ? "/admin/results?" + query : "/admin/results";
}

// The board state as one query string, so it cannot collide with the cohort key fields.
export function boardParam(filters: Partial<CohortFilters>) {
  const params = new URLSearchParams();
  for (const key of ["semester", "q", "programme", "intake", "status"] as const) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (filters.size && filters.size !== 10) params.set("size", String(filters.size));
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  return params.toString();
}

// Reads a carried board state. Every field is re-validated; anything else is dropped.
export function parseBoard(raw: unknown): Partial<CohortFilters> {
  const value = text(raw, 1200);
  if (!value) return {};
  const params = Object.fromEntries(new URLSearchParams(value));
  const state: Partial<CohortFilters> = {};
  for (const key of ["semester", "q", "programme", "intake"] as const) {
    const item = field(params, key);
    if (item) state[key] = key === "q" ? item.replace(/\s+/g, " ") : item;
  }
  const status = readStatus(field(params, "status"));
  if (status) state.status = status;
  const page = readNumber(field(params, "page"));
  if (page) state.page = page;
  const size = readNumber(field(params, "size"), pageSizes);
  if (size) state.size = size;
  return state;
}

export function readReviewNav(params: SearchParams): ReviewNav {
  return { tab: field(params, "tab") === "students" ? "students" : "progress", board: boardParam(parseBoard(params.board)) };
}

function keyParams({ programme, intake, semester }: CohortKey, nav?: Partial<ReviewNav>) {
  const params = new URLSearchParams({ programme, intake, semester });
  if (nav?.tab === "students") params.set("tab", "students");
  const board = boardParam(parseBoard(nav?.board));
  if (board) params.set("board", board);
  return params;
}

export function cohortHref(key: CohortKey, nav?: Partial<ReviewNav>) {
  return "/admin/results/cohort?" + keyParams(key, nav);
}

export function moduleReviewHref(courseId: string, key?: CohortKey, nav?: Partial<ReviewNav>) {
  const path = "/admin/results/" + encodeURIComponent(courseId);
  return key ? path + "?" + keyParams(key, nav) : path;
}

// Module reviews opened from a Semester Review return to it, on the same tab and board state.
export function reviewBackHref(params: SearchParams) {
  const key = readCohortKey(params);
  if (!key) return null;
  const nav = readReviewNav(params);
  return {
    href: cohortHref(key, nav), label: "Semester Review",
    board: cohortsHref(nav.board ? parseBoard(nav.board) : { semester: key.semester }),
  };
}
