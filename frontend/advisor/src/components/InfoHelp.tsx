import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@have/shared/i18n";

type Placement = { top: number; left: number; width: number; anchor: number; above: boolean };

export function InfoHelp({ field }: { field: string }) {
  const { t, i18n } = useTranslation("advisor");
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const pinned = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [placement, setPlacement] = useState<Placement>({ top: 0, left: 0, width: 360, anchor: 24, above: false });
  const available = i18n.exists(`help.${field}`, { ns: "advisor" });

  const position = () => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    const viewport = window.visualViewport;
    const topEdge = viewport?.offsetTop ?? 0;
    const bottomEdge = topEdge + (viewport?.height ?? innerHeight);
    const width = Math.min(360, (viewport?.width ?? innerWidth) - 32);
    const center = rect.left + rect.width / 2;
    const left = Math.max(16, Math.min(center - width / 2, innerWidth - width - 16));
    const height = panel.current?.offsetHeight ?? 0;
    const above = bottomEdge - rect.bottom < height + 26 && rect.top - topEdge > height + 26;
    const top = above ? rect.top - height - 12 : rect.bottom + 12;
    setPlacement({ width, left, above, anchor: center - left, top: Math.max(topEdge + 12, Math.min(top, bottomEdge - height - 12)) });
  };
  const show = () => {
    clearTimeout(hoverTimer.current);
    clearTimeout(exitTimer.current);
    position();
    setClosing(false);
    setOpen(true);
  };
  const close = () => {
    pinned.current = false;
    clearTimeout(hoverTimer.current);
    setClosing(true);
    clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(() => setOpen(false), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 140);
  };
  const deferClose = () => {
    clearTimeout(hoverTimer.current);
    if (!pinned.current) hoverTimer.current = setTimeout(() => { if (!pinned.current) close(); }, 160);
  };

  useLayoutEffect(() => {
    if (open) position();
  }, [open, i18n.language, field]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") { close(); event.stopPropagation(); }
    };
    const outside = (event: PointerEvent) => {
      if (!button.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) close();
    };
    const reposition = () => {
      const rect = button.current?.getBoundingClientRect();
      if (rect) position();
    };
    document.addEventListener("keydown", dismiss, true);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("keydown", dismiss, true);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition);
    };
  }, [open]);
  useEffect(() => () => { clearTimeout(hoverTimer.current); clearTimeout(exitTimer.current); }, []);

  if (!available) return null;
  const { anchor, above, ...style } = placement;
  return <span className="advisor-info-help">
    <button ref={button} type="button" aria-label={t("helpAbout", { label: t(field) })} aria-describedby={open ? id : undefined} aria-expanded={open && !closing}
      onMouseEnter={show} onMouseLeave={deferClose} onFocus={show} onBlur={deferClose} onClick={() => { pinned.current = true; show(); }}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v6" /><circle cx="12" cy="7.5" r=".7" fill="currentColor" stroke="none" /></svg>
    </button>
    {open && createPortal(<div ref={panel} id={id} role="tooltip" className="advisor-help-popover" data-side={above ? "above" : "below"} data-closing={closing}
      style={{ ...style, "--help-anchor": `${anchor}px`, "--help-origin-y": above ? "100%" : "0%" } as CSSProperties}
      onMouseEnter={() => { clearTimeout(hoverTimer.current); clearTimeout(exitTimer.current); setClosing(false); }} onMouseLeave={deferClose}>
      <div className="advisor-help-heading"><span aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-9v.1" /></svg></span><strong>{t(field)}</strong></div>
      <p>{t(`help.${field}`)}</p>
    </div>, button.current?.closest("dialog") ?? document.body)}
  </span>;
}
