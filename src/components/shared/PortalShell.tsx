"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import PortalIcon, { type PortalIconName } from "./PortalIcon";
import styles from "./portal-theme.module.css";

export type PortalNavGroup = {
  label: string;
  collapsible?: boolean;
  hideLabel?: boolean;
  items: { label: string; href: string; icon: PortalIconName; exact?: boolean; relatedHrefs?: string[] }[];
};

export default function PortalShell({
  role, homeHref, groups, demoNotice, accountName, signOutAction, children,
}: {
  role: "Admin" | "Lecturer" | "Student";
  homeHref: string;
  groups: PortalNavGroup[];
  demoNotice?: string;
  accountName?: string;
  signOutAction?: () => Promise<void>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const sidebarId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});

  return (
    <div className={`${styles.portal} ${collapsed ? styles.portalCollapsed : ""}`}>
      <header className={styles.topbar}>
        <div className={styles.topbarStart}>
          <button type="button" className={`${styles.hamburger} ${styles.desktopToggle}`} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} aria-controls={sidebarId} onClick={() => setCollapsed((value) => !value)}>
            <PortalIcon name="menu" size={25}/>
          </button>
          <button type="button" className={`${styles.hamburger} ${styles.mobileToggle}`} aria-label={mobileOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileOpen} aria-controls={sidebarId} onClick={() => setMobileOpen((value) => !value)}>
            <PortalIcon name="menu" size={25}/>
          </button>
          <p className={styles.topbarTitle}>{role} Portal</p>
        </div>
        <div className={styles.topbarEnd}>
          {demoNotice && <span className={styles.demoNote}>{demoNotice}</span>}
        </div>
      </header>

      <aside id={sidebarId} className={`${styles.sidebar} ${mobileOpen ? styles.sidebarMobileOpen : ""}`} aria-label={`${role} sidebar`}>
        <Link href={homeHref} aria-label="ABC University home" title="ABC University home" onNavigate={() => setMobileOpen(false)} className={styles.brand}>
          <span className={styles.brandMark}>ABC</span>
          <span className={styles.brandDetails}>
            <span className={styles.brandName}>ABC University</span>
            <span className={styles.brandCaption}>Student Management System</span>
          </span>
        </Link>
        <nav className={styles.navGroups} aria-label={`${role} navigation`}>
          {groups.map((group, index) => {
            const groupId = `${sidebarId}-group-${index}`;
            const open = !closedGroups[group.label];
            return (
              <section key={group.label} className={group.collapsible ? styles.collapsibleGroup : undefined}>
                {group.collapsible ? (
                  <button type="button" className={`${styles.navLabel} ${styles.groupToggle}`} aria-expanded={open} aria-controls={groupId} onClick={() => setClosedGroups((previous) => ({ ...previous, [group.label]: open }))}>
                    <span>{group.label}</span><PortalIcon name="chevron" size={15} className={open ? "" : styles.chevronClosed}/>
                  </button>
                ) : <p className={group.hideLabel ? "sr-only" : styles.navLabel}>{group.label}</p>}
                <ul id={groupId} className={styles.navList} hidden={group.collapsible && !open}>
                  {group.items.map((item) => {
                    const active = pathname === item.href || (!item.exact && pathname.startsWith(item.href + "/"));
                    const related = item.relatedHrefs?.some((href) => pathname === href || pathname.startsWith(href + "/"));
                    return (
                      <li key={item.href}>
                        <Link href={item.href} aria-label={item.label} title={item.label} aria-current={active ? (pathname === item.href ? "page" : "location") : undefined} onNavigate={() => setMobileOpen(false)}
                          className={`${styles.navLink} ${active ? styles.navLinkActive : ""} ${related ? styles.navLinkRelated : ""}`}>
                          <PortalIcon name={item.icon} className={styles.navIcon}/>
                          <span className={styles.navText}>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </nav>
        <div className={styles.sidebarFooter}>
          <div className={styles.sidebarAccount}>
            <span className={styles.roleAvatar} aria-hidden="true">{role[0]}</span>
            <span className={styles.roleDetails}>
              <span className="block text-sm font-semibold">{accountName ?? `${role} portal`}</span>
              <span className={`block text-xs ${styles.muted}`}>Academic workspace</span>
            </span>
          </div>
          {signOutAction && (
            <form action={signOutAction} className={styles.signOutForm}>
              <button className={styles.signOutButton} type="submit" aria-label="Sign out" title="Sign out">
                <PortalIcon name="logout" className={styles.navIcon}/>
                <span className={styles.signOutLabel}>Sign out</span>
              </button>
            </form>
          )}
        </div>
      </aside>
      <main className={styles.content}>{children}</main>
    </div>
  );
}
