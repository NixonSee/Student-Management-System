"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./student.module.css";

export default function StudentNav() {
  const path = usePathname();
  return (
    <nav className={styles.nav} aria-label="Student navigation">
      <Link href="/student" aria-current={path === "/student" ? "page" : undefined}>My Profile</Link>
      <Link href="/student/results" aria-current={path === "/student/results" ? "page" : undefined}>
        Examination Results
      </Link>
    </nav>
  );
}
