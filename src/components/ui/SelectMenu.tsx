"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";

export type SelectOption = { value: string; label: string };

type Props = {
  options: readonly SelectOption[];
  /** Controlled value. Omit it and pass defaultValue for an uncontrolled field. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Submitted through a hidden input, optionally owned by another form through the form attribute. */
  name?: string;
  form?: string;
  /** Submit the owning form after a choice, as the previous auto-submitting selects did. */
  submitOnChange?: boolean;
  /** Accessible name when there is no visible label. */
  label?: string;
  /** Id of a visible label element. */
  labelledBy?: string;
  id?: string;
  variant?: "field" | "pill" | "sm";
  /** Search box for long lists. "auto" shows it from eight options upwards. */
  searchable?: boolean | "auto";
  disabled?: boolean;
};

// Button + listbox popup (the "select-only" pattern), with an optional combobox search field in the popup.
export default function SelectMenu({
  options, value, defaultValue, onChange, name, form, submitOnChange, label, labelledBy, id,
  variant = "field", searchable = "auto", disabled,
}: Props) {
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({});
  const root = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const baseId = useId();
  const listId = `${baseId}-list`;
  const valueId = `${baseId}-value`;
  const nameId = `${baseId}-name`;
  const withSearch = searchable === "auto" ? options.length >= 8 : searchable;
  const needle = query.trim().toLowerCase();
  const shown = needle ? options.filter((option) => option.label.toLowerCase().includes(needle)) : options;
  const selected = options.find((option) => option.value === current) ?? options[0];
  const optionId = (index: number) => `${baseId}-opt-${index}`;

  // The popup is portalled to <body> with fixed coordinates, so panels that clip overflow never cut it off.
  const place = useCallback(() => {
    const box = trigger.current?.getBoundingClientRect();
    if (!box) return;
    const below = window.innerHeight - box.bottom;
    const up = below < 320 && box.top > below;
    const end = box.left + Math.max(box.width, 240) > window.innerWidth - 12;
    setPosition({
      minWidth: Math.max(box.width, 220),
      ...(up ? { bottom: window.innerHeight - box.top + 6 } : { top: box.bottom + 6 }),
      ...(end ? { right: Math.max(12, window.innerWidth - box.right) } : { left: Math.max(12, box.left) }),
      transformOrigin: `${up ? "bottom" : "top"} ${end ? "right" : "left"}`,
    });
  }, []);

  function show() {
    if (disabled) return;
    place();
    setQuery("");
    setActive(Math.max(0, options.findIndex((option) => option.value === current)));
    setOpen(true);
  }

  function hide(focusTrigger = true) {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  }

  function choose(option: SelectOption | undefined) {
    if (!option) return;
    hide();
    if (option.value === current) return;
    if (value === undefined) setInner(option.value);
    onChange?.(option.value);
    if (submitOnChange && hidden.current) {
      hidden.current.value = option.value;
      hidden.current.form?.requestSubmit();
    }
  }

  useEffect(() => {
    if (!open) return;
    (withSearch ? search.current : list.current)?.focus();
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !popup.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, withSearch, place]);

  useEffect(() => {
    if (open) list.current?.querySelector(`#${CSS.escape(optionId(active))}`)?.scrollIntoView({ block: "nearest" });
  });

  function move(next: number) {
    if (!shown.length) return;
    setActive(Math.min(shown.length - 1, Math.max(0, next)));
  }

  function onPopupKey(event: KeyboardEvent) {
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(active + 1), ArrowUp: () => move(active - 1),
      Home: () => move(0), End: () => move(shown.length - 1),
      PageDown: () => move(active + 8), PageUp: () => move(active - 8),
      Enter: () => choose(shown[active]), Escape: () => hide(),
    };
    if (event.key === "Tab") { hide(false); return; }
    if (keys[event.key] && !(withSearch && (event.key === "Home" || event.key === "End"))) {
      event.preventDefault();
      // Escape closes only this menu, not an enclosing drawer or dialog.
      event.stopPropagation();
      keys[event.key]();
      return;
    }
    // Type-to-select when there is no search field, like a native select.
    if (!withSearch && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = event.timeStamp;
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + event.key.toLowerCase(), at: now };
      const match = shown.findIndex((option) => option.label.toLowerCase().startsWith(typed.current.text));
      if (match >= 0) setActive(match);
    }
  }

  function onTriggerKey(event: KeyboardEvent) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      show();
    }
  }

  return (
    <div ref={root} className={`sm-root ${variant}${open ? " open" : ""}`}>
      {name && <input ref={hidden} type="hidden" name={name} form={form} value={current}/>}
      {label && <span id={nameId} className="sr-only">{label}</span>}
      <button ref={trigger} id={id} type="button" className="sm-btn" disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-labelledby={`${labelledBy ?? (label ? nameId : "")} ${valueId}`.trim()}
        onClick={() => (open ? hide() : show())} onKeyDown={onTriggerKey}>
        <span id={valueId} className="sm-value">{selected?.label ?? ""}</span>
        <Icon name="chevronDown" size={16} className="sm-chev"/>
      </button>
      {open && createPortal(
        <div ref={popup} className="sm-pop" style={position} onKeyDown={onPopupKey}>
          {withSearch && (
            <div className="sm-search">
              <Icon name="search" size={16}/>
              <input ref={search} type="text" role="combobox" aria-label={`Search ${label ?? "options"}`} aria-autocomplete="list"
                aria-expanded="true" aria-controls={listId} aria-activedescendant={shown.length ? optionId(active) : undefined}
                autoComplete="off" spellCheck={false} placeholder="Search" value={query}
                onChange={(event) => { setQuery(event.target.value); setActive(0); }}/>
            </div>
          )}
          <ul ref={list} id={listId} role="listbox" tabIndex={withSearch ? -1 : 0}
            aria-labelledby={labelledBy ?? (label ? nameId : undefined)}
            aria-activedescendant={!withSearch && shown.length ? optionId(active) : undefined}>
            {shown.map((option, index) => (
              <li key={option.value} id={optionId(index)} role="option" aria-selected={option.value === current}
                className={index === active ? "active" : undefined}
                onPointerMove={() => setActive(index)} onClick={() => choose(option)}>
                <span>{option.label}</span>
                {option.value === current && <Icon name="check" size={16}/>}
              </li>
            ))}
            {!shown.length && <li className="sm-none" role="presentation">No matches</li>}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}
