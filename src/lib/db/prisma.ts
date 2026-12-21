import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as typeof globalThis & { smsPrisma?: PrismaClient };

// Lazily initialise so static builds never need a live database connection.
export function getPrisma(): PrismaClient {
  if (globalForPrisma.smsPrisma) return globalForPrisma.smsPrisma;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  globalForPrisma.smsPrisma = client;
  return client;
}
