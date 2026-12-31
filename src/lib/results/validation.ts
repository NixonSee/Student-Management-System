import { Prisma } from "../../generated/prisma/client";

export type DecimalInput = Prisma.Decimal | number | string;

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

// Accept plain decimal text, never coercing blank or missing values to zero.
export function parseDecimal(input: unknown): Prisma.Decimal | null {
  if (typeof input === "string") {
    const text = input.trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
    return new Prisma.Decimal(text);
  }
  if (typeof input === "number" && Number.isFinite(input)) return new Prisma.Decimal(input);
  if (Prisma.Decimal.isDecimal(input) && input.isFinite()) return input;
  return null;
}
