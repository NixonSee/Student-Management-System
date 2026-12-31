import { Prisma } from "../src/generated/prisma/client";
import { calculateResult } from "../src/lib/results/result-calculation";
import { demoSummaries, type DemoData } from "./results-demo-data";

// Only these fixed, credential-free messages may be displayed by the CLI.
export class DemoError extends Error {}

export function demoMode(args: string[], env: NodeJS.ProcessEnv) {
  const mode = args[0];
  if (args.length !== 1 || (mode !== "--dry-run" && mode !== "--apply")) {
    throw new DemoError("Choose exactly one mode, --dry-run or --apply.");
  }
  if (env.NODE_ENV?.trim().toLowerCase() === "production") throw new DemoError("Production is not permitted.");
  if (mode === "--apply" && env.SMS_ALLOW_RESULTS_DEMO !== "1") {
    throw new DemoError("Apply requires explicit SMS_ALLOW_RESULTS_DEMO=1 permission.");
  }
  return mode;
}

export function localConnection(env: NodeJS.ProcessEnv, dryRun: boolean) {
  const refused = new DemoError("Use only a local PostgreSQL sms_db database with the public schema and no routing overrides.");
  if (["PGHOST", "PGHOSTADDR", "PGPORT", "PGDATABASE", "PGOPTIONS", "PGSERVICE", "PGSERVICEFILE"].some((key) => env[key])) {
    throw refused;
  }
  try {
    const url = new URL(env.DATABASE_URL ?? "");
    const params = url.searchParams;
    const ssl = params.get("sslmode");
    if (!["postgres:", "postgresql:"].includes(url.protocol) || url.pathname !== "/sms_db" || url.hash
      || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      || [...params.keys()].some((key) => !["schema", "sslmode"].includes(key) || params.getAll(key).length !== 1)
      || (params.get("schema") ?? "public") !== "public"
      || (ssl !== null && !["disable", "require", "verify-ca", "verify-full"].includes(ssl))) throw refused;
    // Pin the address and database instead of forwarding a URL for a second parser.
    return {
      host: url.hostname === "[::1]" ? "::1" : "127.0.0.1", database: "sms_db",
      port: Number(url.port || 5432), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
      ssl: ssl !== null && ssl !== "disable",
      options: "-c search_path=public" + (dryRun ? " -c default_transaction_read_only=on" : ""),
    };
  } catch {
    throw refused;
  }
}

type Row = { id: string } & Record<string, unknown>;

function sameRow(expected: Row, actual: Row) {
  return Object.entries(expected).every(([key, value]) => {
    const other = actual[key];
    if (value instanceof Date) return other instanceof Date && other.getTime() === value.getTime();
    if (Prisma.Decimal.isDecimal(value)) return Prisma.Decimal.isDecimal(other) && value.eq(other);
    return value === other;
  });
}

// Match complete sets only. No repairs, upserts or partial inserts.
export function checkExisting(expected: DemoData, actual: DemoData): "insert" | "unchanged" {
  if (Object.values(actual).every((rows) => rows.length === 0)) return "insert";
  for (const table of ["courses", "assignments", "enrolments", "assessments", "marks"] as const) {
    const stored = new Map<string, Row>(actual[table].map((row) => [row.id, row]));
    if (actual[table].length !== expected[table].length || expected[table].some((row) => {
      const existing = stored.get(row.id);
      return !existing || !sameRow(row, existing);
    })) throw new DemoError(`Partial or conflicting demonstration ${table}. No changes made.`);
  }

  const conflict = new DemoError("Partial or conflicting demonstration results. No changes made.");
  const original = new Map(expected.results.map((row) => [row.enrolmentId, row]));
  const stored = new Map(actual.results.map((row) => [row.enrolmentId, row]));
  const enrolments = new Set(expected.enrolments.map((row) => row.id));
  if (stored.size !== actual.results.length || actual.results.some((row) => !enrolments.has(row.enrolmentId))
    || demoSummaries(actual).some((summary) => summary.status === "BLOCKED")) throw conflict;

  const definitions = new Map(expected.assessments.map((row) => [row.id, row]));
  for (const enrolmentId of enrolments) {
    const before = original.get(enrolmentId);
    const now = stored.get(enrolmentId);
    if (!now) {
      if (before) throw conflict;
      continue;
    }
    if (before?.status === "PUBLISHED") {
      if (!sameRow(before, now)) throw conflict;
      continue;
    }
    // A previously ready or draft offering may have progressed through the admin workflow.
    if (before && (before.id !== now.id || !now.calculatedAt || now.calculatedAt < before.calculatedAt!)) throw conflict;
    const expectedResult = calculateResult(expected.marks.filter((mark) => mark.enrolmentId === enrolmentId).map((mark) => {
      const item = definitions.get(mark.assessmentId)!;
      return { score: mark.score, weight: item.weight, maxMark: item.maxMark };
    }));
    if (!expectedResult.ok || !now.finalPercentage?.eq(expectedResult.value.finalPercentage)) throw conflict;
  }
  return "unchanged";
}
