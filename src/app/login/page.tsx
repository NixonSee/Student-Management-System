import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";
import AuthFrame from "@/components/ui/AuthFrame";
import { Icon } from "@/components/ui";
import { FlashToast } from "@/components/ui/Toast";
import LoginForm from "./LoginForm";

export const metadata: Metadata = { title: "Sign in | ABC University" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ activated?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect(roleHome(user.role));
  return (
    <AuthFrame labelledBy="login-title">
      <div>
        <h1 id="login-title">Welcome back</h1>
        <p className="lede">Sign in with your university account.</p>
      </div>
      {(await searchParams).activated === "1" &&
        <FlashToast param="activated" message="Account activated. Sign in with your new password."/>}
      <LoginForm/>
      <div className="or">New student?</div>
      <Link className="btn btn-secondary btn-lg btn-block" href="/activate"><Icon name="shield"/>Activate your account</Link>
      <details className="disc">
        <summary><Icon name="help"/><span>Need help signing in?</span><Icon name="chevronDown" className="rot"/></summary>
        <div className="disc-body">
          <p>
            Use the email address your university registered for you.
            If you need an account or have forgotten your password, contact your
            university administrator.
          </p>
        </div>
      </details>
    </AuthFrame>
  );
}
