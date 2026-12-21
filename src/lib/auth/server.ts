import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getPrisma } from "@/lib/db/prisma";
import { createAuthService } from "./service";
import { parseSessionSecret, SESSION_COOKIE } from "./session-token";
import { roleHome, type UserRole } from "./roles";

export function getAuthService() {
  return createAuthService(getPrisma(), parseSessionSecret(process.env.SMS_SESSION_SECRET));
}

// Request-render cache only. Every new request/action rechecks the account.
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getAuthService().readSession(token);
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(role: UserRole) {
  const user = await requireUser();
  if (user.role !== role) redirect(roleHome(user.role));
  return user;
}
