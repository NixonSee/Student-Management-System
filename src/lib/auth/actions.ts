"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthService } from "./server";
import { normalizeEmail } from "./service";
import { beginLogin } from "./throttle";
import { SESSION_COOKIE, SESSION_SECONDS } from "./session-token";
import { roleHome } from "./roles";

type LoginState = { error: string | null };

const genericError = "Unable to sign in. Check your email and password, or try again shortly.";

export async function loginAction(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = formData.get("email");
  const password = formData.get("password");
  const normalized = typeof email === "string" ? normalizeEmail(email) : null;
  if (!normalized || typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 512) {
    return { error: genericError };
  }
  const finish = beginLogin(normalized);
  if (!finish) return { error: genericError };
  let success = false;
  let destination: string | undefined;
  try {
    const result = await getAuthService().authenticate(normalized, password);
    if (!result) return { error: genericError };
    const store = await cookies();
    store.set(SESSION_COOKIE, result.token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production",
      sameSite: "lax", path: "/", maxAge: SESSION_SECONDS,
    });
    success = true;
    destination = roleHome(result.user.role);
  } catch {
    // Do not log credentials, session tokens, or connection strings.
    console.error("SMS login could not be completed.");
    return { error: genericError };
  } finally {
    finish(success);
  }
  redirect(destination!);
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: 0,
  });
  redirect("/login");
}
