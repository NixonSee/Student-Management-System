import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/server";
import { roleHome } from "@/lib/auth/roles";

// Compatibility route for any existing links.
export default async function AccountLanding() {
  const user = await requireUser();
  redirect(roleHome(user.role));
}
