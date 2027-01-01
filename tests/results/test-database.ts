import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../src/generated/prisma/client";

// Only an explicitly configured, migrated local sms_test database may receive temporary rows.
// The shared sms_db demonstration database is always refused.
export const testUrl = process.env.SMS_TEST_DATABASE_URL;
export const skip = !testUrl && "Set SMS_TEST_DATABASE_URL to an isolated, migrated local sms_test database";

export async function connectTestDatabase() {
  assert.ok(testUrl && URL.canParse(testUrl), "Invalid test database configuration.");
  const url = new URL(testUrl);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol));
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "The test database must be local.");
  assert.ok(url.pathname === "/sms_test", "Only the sms_test database may be used.");
  assert.ok((url.searchParams.get("schema") ?? "public") === "public");
  assert.ok([...url.searchParams.keys()].every((key) => ["schema", "sslmode"].includes(key)));
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: testUrl }) });
  try {
    const [target] = await db.$queryRaw<{ db: string; schema: string }[]>`SELECT current_database() AS db, current_schema() AS schema`;
    // Also rules out the sms_db demonstration database, whatever the URL claimed.
    assert.ok(target.db === "sms_test" && target.schema === "public", "Connected to the wrong database.");
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
  return db;
}
