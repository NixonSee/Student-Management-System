"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "./Icon";

export type ToastTone = "ok" | "bad" | "info";
export type ToastInput = {
  message: string;
  tone?: ToastTone;
  /** Repeated ids are ignored while the first toast is still visible. */
  id?: string;
  /** Visual only: use when an inline role="alert" message already announces the same text. */
  silent?: boolean;
};
type Toast = Required<Pick<ToastInput, "message" | "tone" | "id">> & { silent: boolean };

const ToastContext = createContext<(toast: ToastInput) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

const icons = { ok: "checkCircle", bad: "alert", info: "info" } as const;
let sequence = 0;

// Lives in the root layout, so toasts survive client navigation, redirects and router.refresh().
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [polite, setPolite] = useState("");
  const [assertive, setAssertive] = useState("");

  const push = useCallback(({ message, tone = "ok", id, silent = false }: ToastInput) => {
    const key = id ?? `toast-${++sequence}`;
    setToasts((current) => current.some((toast) => toast.id === key)
      ? current
      : [...current.slice(-2), { id: key, message, tone, silent }]);
    if (silent) return;
    // Live regions exist before the text arrives; clearing first lets a repeated message be announced again.
    const announce = tone === "bad" ? setAssertive : setPolite;
    announce("");
    window.setTimeout(() => announce(message), 60);
  }, []);

  const dismiss = useCallback((id: string) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <section className="toasts" aria-label="Notifications">
        {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={dismiss}/>)}
      </section>
      <div className="sr-only" role="status" aria-live="polite">{polite}</div>
      <div className="sr-only" role="alert" aria-live="assertive">{assertive}</div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.tone === "bad" ? 9000 : 6000);

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(1500, remaining.current - (Date.now() - started));
    };
  }, [paused, onDismiss, toast.id]);

  return (
    <div className={`toast ${toast.tone}`} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <Icon name={icons[toast.tone]}/>
      <p>{toast.message}</p>
      <button type="button" className="icon-btn" aria-label="Dismiss notification" onClick={() => onDismiss(toast.id)}>
        <Icon name="x" size={16}/>
      </button>
    </div>
  );
}

/**
 * Shows a toast for a result carried in the URL after a redirect (for example ?saved=1), then removes
 * that parameter so a browser refresh or Back does not show the same toast again.
 */
export function FlashToast({ message, param, tone = "ok" }: { message: string; param: string; tone?: ToastTone }) {
  const toast = useToast();
  useEffect(() => {
    toast({ id: `flash:${param}:${message}`, message, tone });
    const url = new URL(window.location.href);
    if (!url.searchParams.has(param)) return;
    url.searchParams.delete(param);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, [toast, message, param, tone]);
  return null;
}
