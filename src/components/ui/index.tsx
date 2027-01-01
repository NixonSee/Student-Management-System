import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export { Icon, type IconName };

const inner = { fill: "var(--crest-inner, #fff)" };

export function Crest({ className = "crest" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 54" aria-hidden="true" focusable="false" fill="currentColor">
      <path d="M24 1 46 7v17c0 14-9 23-22 29C11 47 2 38 2 24V7Z"/>
      <path style={inner} d="m24 8 11 20-5.6 1L24 18l-5.4 11-5.6-1Z"/>
      <path style={inner} d="M9 30c5.5 0 10 1.2 14 3.6v4.6A35 35 0 0 0 11 34Zm30 0c-5.5 0-10 1.2-14 3.6v4.6A35 35 0 0 1 37 34Z"/>
      <path d="M15 38q5 1 9 4 4-3 9-4" style={{ stroke: "var(--crest-inner, #fff)" }} strokeWidth="2" fill="none"/>
    </svg>
  );
}

export function BrandText() {
  return <span><b>ABC University</b><small>Student Management System</small></span>;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const tints = ["var(--sage)", "var(--sky)", "var(--peach)", "var(--butter)", "var(--mist)"];

/** Stable pastel for an avatar, derived from an identifier. */
export function tint(key: string) {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return tints[hash % tints.length];
}

export function Avatar({ name, id, size }: { name: string; id?: string; size?: "sm" | "lg" }) {
  return <span className={size ? `av ${size}` : "av"} style={{ "--av": tint(id ?? name) } as CSSProperties} aria-hidden="true">{initials(name)}</span>;
}

export function Progress({ value, max = 100, label, tone, showValue = false, text }: {
  value: number; max?: number; label: string; tone?: "ok" | "warn" | "bad"; showValue?: boolean; text?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const percentage = Math.max(0, Math.min(100, value / safeMax * 100));
  return (
    <div className={tone ? `prog ${tone}` : "prog"}>
      <div className="track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(Math.max(value, 0), max)}
        aria-valuetext={text}>
        <div className="fill" style={{ width: `${percentage}%` }}/>
      </div>
      {showValue && <b>{text ?? `${Math.round(percentage)}%`}</b>}
    </div>
  );
}

export type TileTone = "feature" | "plain" | "sage" | "sky" | "peach" | "butter" | "mist";

export function Tile({ label, value, icon, sub, tone = "plain", href, current, children, ariaLabel, extra }: {
  label: string; value: ReactNode; icon: IconName; sub?: ReactNode; tone?: TileTone; href?: string; current?: boolean; children?: ReactNode; ariaLabel?: string;
  /** A secondary control inside a linked tile. The main link then stretches over the tile instead of wrapping it. */
  extra?: ReactNode;
}) {
  const className = tone === "feature" || tone === "plain" ? `tile ${tone}` : "tile";
  const style = tone === "feature" || tone === "plain" ? undefined : { "--t": `var(--${tone})` } as CSSProperties;
  const body = (
    <>
      <span className="t-top">{label}<span className="t-ic"><Icon name={icon}/></span></span>
      <span className="t-val">{value}</span>
      {children}
      {sub !== undefined && <span className="t-sub">{sub}</span>}
    </>
  );
  if (href && extra) {
    return (
      <div className={`${className} has-extra`} style={style}>
        <Link href={href} className="tile-main" aria-current={current ? "true" : undefined} aria-label={ariaLabel} scroll={false} prefetch={false}>{body}</Link>
        <div className="t-extra">{extra}</div>
      </div>
    );
  }
  return href
    ? <Link href={href} className={className} style={style} aria-current={current ? "true" : undefined} aria-label={ariaLabel} scroll={false} prefetch={false}>{body}</Link>
    : <div className={className} style={style}>{body}</div>;
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {items.map((item, index) => index < items.length - 1 && item.href
        ? <span key={index} style={{ display: "contents" }}><Link href={item.href}>{item.label}</Link><Icon name="chevronRight" size={14}/></span>
        : <span key={index} aria-current={index === items.length - 1 ? "page" : undefined}>{item.label}</span>)}
    </nav>
  );
}

/** Route loading placeholder: announces the label once and draws the page outline. */
export function PageSkeleton({ label, title, tiles = 4 }: { label: string; title?: string; tiles?: number }) {
  return (
    <div className="page-skeleton">
      <p role="status" className="sr-only">{label}</p>
      {title
        ? <header className="ph"><div><h1>{title}</h1></div></header>
        : <div className="skeleton" style={{ width: 280, height: 36, marginBottom: 24 }} aria-hidden="true"/>}
      {tiles > 0 && (
        <div className="tiles" style={{ "--n": tiles } as CSSProperties} aria-hidden="true">
          {Array.from({ length: tiles }, (_, index) => <div key={index} className="tile skeleton"/>)}
        </div>
      )}
      <div className="panel skeleton" style={{ height: 300 }} aria-hidden="true"/>
    </div>
  );
}

export function Empty({ title, children, icon = "search", action }: { title: string; children?: ReactNode; icon?: IconName; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="sq"><Icon name={icon} size={22}/></span>
      <b>{title}</b>
      {children && <span>{children}</span>}
      {action}
    </div>
  );
}
