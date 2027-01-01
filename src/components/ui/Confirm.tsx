"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  icon?: IconName;
};

/**
 * Promise-based replacement for window.confirm. Render the returned element once in the component.
 * Cancel, the close button, Escape and the backdrop all resolve to false.
 */
export function useConfirm() {
  const [request, setRequest] = useState<{ options: ConfirmOptions; resolve: (value: boolean) => void } | null>(null);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    setRequest({ options, resolve });
  }), []);
  const element = request ? (
    <ConfirmDialog {...request.options} onDone={(value) => { request.resolve(value); setRequest(null); }}/>
  ) : null;
  return [confirm, element] as const;
}

function ConfirmDialog({ title, message, confirmLabel, cancelLabel = "Cancel", tone = "primary", icon, onDone }: ConfirmOptions & {
  onDone: (value: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const accepted = useRef(false);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    // Start on the safe choice. showModal would otherwise focus the close button.
    cancel.current?.focus();
  }, []);

  const close = (value: boolean) => {
    accepted.current = value;
    dialog.current?.close();
  };

  return (
    // The native dialog returns focus to the control that opened it when it closes.
    <dialog ref={dialog} className="dialog confirm" aria-labelledby={titleId} aria-describedby={message ? messageId : undefined}
      onClose={() => onDone(accepted.current)}
      onClick={(event) => { if (event.target === event.currentTarget) close(false); }}>
      <div className="d-h">
        <div className="d-title">
          <span className={`d-ic ${tone}`} aria-hidden="true"><Icon name={icon ?? (tone === "danger" ? "alert" : "help")}/></span>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={() => close(false)}><Icon name="x"/></button>
      </div>
      {message && <div className="d-b"><p id={messageId}>{message}</p></div>}
      <div className="d-f">
        <button ref={cancel} type="button" className="btn btn-secondary" onClick={() => close(false)}>{cancelLabel}</button>
        <button type="button" className={tone === "danger" ? "btn btn-danger" : "btn btn-primary"} onClick={() => close(true)}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
