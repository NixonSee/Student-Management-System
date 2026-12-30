import "dotenv/config";
import { spawnSync } from "node:child_process";

// Keep the application configuration untouched. The child receives only the test URL.
const configured = process.env.SMS_TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!configured) throw new Error("Configure a local PostgreSQL connection before running student tests.");
let target;
try {
  target = new URL(configured);
} catch {
  throw new Error("Invalid PostgreSQL connection URL.");
}
if (!process.env.SMS_TEST_DATABASE_URL && target.pathname === "/sms_db") target.pathname = "/sms_test";
if (!["postgres:", "postgresql:"].includes(target.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    target.pathname !== "/sms_test" || (target.searchParams.get("schema") ?? "public") !== "public" ||
    [...target.searchParams.keys()].some((key) => !["schema", "sslmode"].includes(key))) {
  throw new Error("Student integration tests require a local sms_test database.");
}
const result = spawnSync(process.execPath, [
  "--import", "tsx", "--test", "--test-concurrency=1",
  "tests/student/profile.test.ts", "tests/student/registration.integration.test.ts",
], {
  env: { ...process.env, DATABASE_URL: target.href, SMS_TEST_DATABASE_URL: target.href },
  stdio: "inherit",
});
process.exitCode = result.status ?? 1;
