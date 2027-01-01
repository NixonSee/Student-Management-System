import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrismaClient } from "../../src/generated/prisma/client";
import {
  dashboardPage, filterCatalog, pageRange, readFilters, resultsHref, type CatalogEntry, type SearchParams,
} from "../../src/lib/results/dashboard";
import { assessReadiness, type OfferingStatus } from "../../src/lib/results/readiness";
import { createReadinessService } from "../../src/lib/results/server/service";

const staff = [{ id: "p1", name: "Annie Lim" }, { id: "p2", name: "Sam Lee" }];
const entries: CatalogEntry[] = [
  { id: "b", name: "Cloud Computing", code: "CC1", semester: "2026-S2", groupNumber: 2, lecturers: staff },
  { id: "a", name: "Cloud Computing", code: "CC1", semester: "2026-S2", groupNumber: 1, lecturers: [staff[1]] },
  { id: "old", name: "Cloud Computing", code: "CC1", semester: "2026-S1", groupNumber: 1, lecturers: [] },
  { id: "c", name: "Data Science", code: "DS2", semester: "2026-S2", groupNumber: 1, lecturers: [staff[0]] },
];
const states: OfferingStatus[] = ["READY", "DRAFT", "PUBLISHED", "BLOCKED"];

function dashboard(params: SearchParams, catalog = entries) {
  const rows = catalog.map((entry, i) => ({
    ...assessReadiness({ ...entry, enrolments: [], assessments: [], marks: [], results: [] }),
    status: states[i % states.length],
  }));
  return dashboardPage(filterCatalog(catalog, params), rows);
}

test("latest semester is selected by natural order with independent teaching groups", () => {
  assert.deepEqual(dashboard({}).rows.map((row) => row.id), ["a", "b", "c"]);
  const result = dashboard({}, [...entries, { ...entries[0], id: "new", semester: "2026-S10" }]);
  assert.deepEqual(result.options.semesters, ["2026-S10", "2026-S2", "2026-S1"]);
  assert.equal(result.filters.semester, "2026-S10");
  assert.deepEqual(result.options.groups, ["1", "2"]);
  assert.deepEqual(result.options.lecturers, staff);
});

test("all semesters and individual semesters retain unassigned offerings", () => {
  assert.equal(dashboard({ semester: "all" }).counts.total, 4);
  assert.deepEqual(dashboard({ semester: "2026-S1" }).rows[0].lecturers, []);
});

test("case-insensitive code, name and lecturer searches work with combined filters", () => {
  assert.equal(dashboard({ q: " cC1 " }).counts.total, 2);
  assert.equal(dashboard({ semester: "all", q: "Cloud   COMPUTING" }).counts.total, 3);
  const result = dashboard({ q: "sam  lee", lecturer: "p1", group: "2" });
  assert.deepEqual(result.rows.map((row) => row.id), ["b"]);
  assert.deepEqual(result.rows[0].lecturers, ["Annie Lim", "Sam Lee"]);
  assert.deepEqual(result.counts, { total: 1, READY: 1, BLOCKED: 0, DRAFT: 0, PUBLISHED: 0 });
});

test("status selection limits rows without narrowing the other cards", () => {
  const result = dashboard({ semester: "all", status: "PUBLISHED" });
  assert.deepEqual(result.counts, { total: 4, READY: 1, BLOCKED: 1, DRAFT: 1, PUBLISHED: 1 });
  assert.deepEqual(result.rows.map((row) => row.id), ["old"]);
  assert.equal(result.range.total, 1);
  assert.equal(dashboard({ status: "PUBLISHED" }).range.total, 0);
});

test("unknown, repeated and invalid URL values are safe", () => {
  const result = dashboard({ semester: "missing", q: ["a", "b"], status: "constructor", lecturer: "bad",
    group: "-2", size: "500", page: "-5" });
  assert.deepEqual(result.filters, { semester: "2026-S2", q: "", group: "", lecturer: "", status: "", size: 10, page: 1 });
  assert.equal(readFilters({ q: "x".repeat(201) }).q, "");
});

test("review links and return links keep only supported query parameters", () => {
  const filters = readFilters({ semester: "all", q: "A & B", group: "2", lecturer: "p2", status: "DRAFT",
    size: "25", page: "3", returnTo: "https://example.invalid" });
  const suffix = "?semester=all&q=A+%26+B&group=2&lecturer=p2&status=DRAFT&size=25&page=3";
  assert.equal(resultsHref(filters, "course-2"), "/admin/results/course-2" + suffix);
  assert.equal(resultsHref(filters), "/admin/results/modules" + suffix);
});

test("matching rows are counted before paging and page boundaries never duplicate modules", () => {
  const catalog = Array.from({ length: 109 }, (_, i) => ({ ...entries[0], id: String(i), code: "A" + i }));
  const first = dashboard({ size: "25", status: "READY" }, catalog);
  const last = dashboard({ size: "25", status: "READY", page: "99" }, catalog);
  assert.equal(first.counts.total, 109);
  assert.equal(first.counts.READY, 28);
  assert.equal(first.rows.length, 25);
  assert.equal(last.range.page, 2);
  assert.equal(last.range.end, 28);
  assert.equal(new Set([...first.rows, ...last.rows].map((row) => row.id)).size, 28);
  assert.equal(dashboard({ size: "50" }, catalog).rows.length, 50);
  assert.deepEqual(pageRange(109, 6, 10).numbers, [4, 5, 6, 7, 8]);
});

test("empty catalog does not produce an invalid range", () => {
  const result = dashboard({ page: "3" }, []);
  assert.equal(result.filters.semester, "all");
  assert.equal(result.range.page, 1);
  assert.equal(result.range.end, 0);
  assert.equal(result.counts.total, 0);
});

test("new dashboard and review reads reject inactive or wrong-role accounts before offering queries", async () => {
  const tx = {
    $executeRaw: async () => 0,
    users: { findFirst: async ({ where }: { where: { id: string; role: string; status: string } }) => {
      assert.deepEqual(where, { id: "denied", role: "ADMIN", status: "ACTIVE" });
      return null;
    } },
  };
  const db = { $transaction: (read: (value: typeof tx) => unknown) => read(tx) } as unknown as PrismaClient;
  const service = createReadinessService(db);
  await assert.rejects(service.getDashboardPage("denied", {}), { code: "FORBIDDEN" });
  await assert.rejects(service.getOffering("denied", "a"), { code: "FORBIDDEN" });
  await assert.rejects(service.getDashboardPage("", {}), { code: "FORBIDDEN" });
});
