"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Icon, { type IconName } from "./Icon";
import { Avatar, BrandText, Crest } from "./index";

/** `detail` is a secondary line, e.g. the semester and group that tell identical course names apart. */
export type ShellNavItem = { label: string; detail?: string; href: string; icon: IconName; exact?: boolean; relatedHrefs?: string[] };
export type ShellNavGroup = { label: string; collapsible?: boolean; items: ShellNavItem[] };

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export default function AppShell({ roleLabel, homeHref, groups, accountName, accountDetail, signOutAction, children }: {
  roleLabel: string;
  homeHref: string;
  groups: ShellNavGroup[];
  accountName: string;
  accountDetail: string;
  signOutAction: () => Promise<void>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const sideId = useId();
  const [open, setOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const menuButton = useRef<HTMLButtonElement>(null);
  const side = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    side.current?.querySelector<HTMLElement>("a, button")?.focus();
    const button = menuButton.current;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    // The drawer only exists below 960px; close it when the sidebar becomes permanent.
    const desktop = window.matchMedia("(min-width: 961px)");
    const onDesktop = () => { if (desktop.matches) setOpen(false); };
    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onDesktop);
    return () => {
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onDesktop);
      button?.focus({ preventScroll: true });
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div className={open ? "app drawer" : "app"}>
      <aside id={sideId} ref={side} className="side" aria-label={`${roleLabel} sidebar`}>
        <Link className="brand" href={homeHref} onNavigate={close} aria-label="ABC University home"><Crest/><BrandText/></Link>
        <nav aria-label={`${roleLabel} navigation`}>
          {groups.map((group, index) => {
            const listId = `${sideId}-group-${index}`;
            const expanded = !closedGroups[group.label];
            return (
              <div key={group.label}>
                {group.collapsible ? (
                  <button type="button" className="nav-label" aria-expanded={expanded} aria-controls={listId}
                    onClick={() => setClosedGroups((previous) => ({ ...previous, [group.label]: expanded }))}>
                    <span>{group.label}</span><Icon name="chevronDown" size={15} className={expanded ? undefined : "rot-closed"}/>
                  </button>
                ) : <p className="nav-label">{group.label}</p>}
                <ul id={listId} className="nav" hidden={group.collapsible && !expanded}>
                  {group.items.map((item) => {
                    const active = item.exact ? pathname === item.href : matches(pathname, item.href);
                    const related = !active && item.relatedHrefs?.some((href) => matches(pathname, href));
                    return (
                      <li key={item.href}>
                        <Link href={item.href} onNavigate={close} title={item.detail ? `${item.label} · ${item.detail}` : item.label}
                          aria-current={active ? (pathname === item.href ? "page" : "location") : undefined}
                          data-related={related || undefined}>
                          <Icon name={item.icon} size={19}/><span>{item.label}{item.detail && <small>{item.detail}</small>}</span>
                        </Link>
                      </li>
                    );
                  })}
                  {!group.items.length && <li className="nav-label" style={{ paddingTop: 4 }}>None assigned</li>}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          <div className="me">
            <Avatar name={accountName} size="sm"/>
            <span className="me-txt" title={`${accountName} · ${accountDetail}`}><b>{accountName}</b><small>{accountDetail}</small></span>
            <form action={signOutAction}>
              <button type="submit" className="icon-btn" aria-label="Sign out" title="Sign out"><Icon name="logout"/></button>
            </form>
          </div>
        </div>
      </aside>
      <div className="side-scrim" onClick={close} aria-hidden="true"/>
      <div className="main">
        <header className="top">
          <button ref={menuButton} type="button" className="icon-btn outlined" aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open} aria-controls={sideId} onClick={() => setOpen((value) => !value)}>
            <Icon name={open ? "x" : "menu"} size={20}/>
          </button>
          <Link className="brand" href={homeHref} aria-label="ABC University home"><Crest/><BrandText/></Link>
        </header>
        <main className="page" id="main">{children}</main>
      </div>
    </div>
  );
}
