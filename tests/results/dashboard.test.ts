import assert from "node:assert/strict";
import { test } from "node:test";
import type { PrismaClient } from "../../src/generated/prisma/client";
import { normalizeSearch, pageRange, statusLabels } from "../../src/lib/results/dashboard";
import { createReadinessService } from "../../src/lib/results/server/service";

test("page ranges clamp to the available pages and never produce an invalid range", () => {
  assert.deepEqual(pageRange(109, 6, 10).numbers, [4, 5, 6, 7, 8]);
  const last = pageRange(28, 99, 25);
  assert.deepEqual([last.page, last.pages, last.offset, last.end], [2, 2, 25, 28]);
  const empty = pageRange(0, 3, 10);
  assert.deepEqual([empty.page, empty.pages, empty.offset, empty.end, empty.numbers], [1, 1, 0, 0, [1]]);
  assert.deepEqual(pageRange(3, -4, 10).page, 1);
});

test("search text is trimmed, collapsed and case-insensitive", () => {
  assert.equal(normalizeSearch("  Cloud \t  Computing "), "cloud computing");
  assert.deepEqual(Object.keys(statusLabels), ["BLOCKED", "READY", "DRAFT", "PUBLISHED"]);
});

test("administrator reads reject inactive or wrong-role accounts before any results query", async () => {
  const tx = {
    $executeRaw: async () => 0,
    users: { findFirst: async ({ where }: { where: { id: string; role: string; status: string } }) => {
      assert.deepEqual(where, { id: "denied", role: "ADMIN", status: "ACTIVE" });
      return null;
    } },
  };
  const db = { $transaction: (read: (value: typeof tx) => unknown) => read(tx) } as unknown as PrismaClient;
  const service = createReadinessService(db);
  const key = { programme: "Software Engineering", intake: "2026-01", semester: "2026-S1" };
  await assert.rejects(service.getCohortBoard("denied", {}), { code: "FORBIDDEN" });
  await assert.rejects(service.getCohortSemester("denied", key), { code: "FORBIDDEN" });
  await assert.rejects(service.getOffering("denied", "a"), { code: "FORBIDDEN" });
  await assert.rejects(service.getCohortBoard("", {}), { code: "FORBIDDEN" });
});
