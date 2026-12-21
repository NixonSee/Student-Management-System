export type UserRole = "ADMIN" | "LECTURER" | "STUDENT";

export function roleHome(role: UserRole): string {
  switch (role) {
    case "ADMIN": return "/admin";
    case "STUDENT": return "/student";
    case "LECTURER": return "/lecturer/marks/overview";
  }
}
