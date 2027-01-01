import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";
import AuthFrame from "@/components/ui/AuthFrame";
import { Crumbs, Icon } from "@/components/ui";
import ActivationForm from "./ActivationForm";

export const metadata: Metadata = { title: "Student activation | ABC University" };

export default async function ActivatePage() {
  const user = await getCurrentUser();
  if (user) redirect(roleHome(user.role));
  return (
    <AuthFrame labelledBy="activate-title">
      <div>
        <Crumbs items={[{ label: "Sign in", href: "/login" }, { label: "Activate account" }]}/>
        <h1 id="activate-title">Activate your account</h1>
        <p className="lede">Use the university email and one-time code provided by your administrator.</p>
      </div>
      <ActivationForm/>
      <Link className="link" href="/login"><Icon name="arrowLeft" size={16}/>Back to sign in</Link>
    </AuthFrame>
  );
}
