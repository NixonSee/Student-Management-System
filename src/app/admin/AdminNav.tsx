"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import PortalIcon from "@/components/shared/PortalIcon";
import UniversityBrand from "@/components/shared/UniversityBrand";
import styles from "./admin.module.css";

export default function AdminNav({ children }: { children: ReactNode }) {
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const close = () => drawer.current?.close();

  useEffect(() => {
    // Release the modal focus trap when switching to the desktop sidebar.
    const desktop = window.matchMedia("(min-width: 961px)");
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  const menu = (
    <div className={styles.menu}>
      <div className={styles.brandRow}>
        <Link href="/admin" aria-label="ABC University home" onNavigate={close}>
          <UniversityBrand />
        </Link>
        <button type="button" className={styles.closeMenu} aria-label="Close navigation" onClick={close}>
          <PortalIcon name="plus" size={26} />
        </button>
      </div>
      <nav className={styles.nav} aria-label="Admin navigation">
        <Link href="/admin" aria-current={path === "/admin" ? "page" : undefined} onNavigate={close}>
          <PortalIcon name="dashboard" /> Overview
        </Link>
        <Link href="/admin/students" aria-current={path === "/admin/students" ? "page" :
          path.startsWith("/admin/students/") ? "location" : undefined} onNavigate={close}>
          <PortalIcon name="students" /> Student management
        </Link>
        <Link href="/admin/results" aria-current={path === "/admin/results" ? "page" :
          path.startsWith("/admin/results/") ? "location" : undefined} onNavigate={close}>
          <PortalIcon name="marks" /> Examination Results
        </Link>
      </nav>
      {children}
    </div>
  );

  return (
    <>
      <aside className={styles.sidebar}>{menu}</aside>
      <header className={styles.mobileBar}>
        <button type="button" aria-label="Open navigation" aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}>
          <PortalIcon name="menu" size={25} />
        </button>
        <Link href="/admin" aria-label="ABC University home"><UniversityBrand /></Link>
      </header>
      <dialog ref={drawer} aria-label="Admin menu" className={styles.drawer}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        {menu}
      </dialog>
    </>
  );
}
