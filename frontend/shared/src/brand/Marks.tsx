import type { ReactNode } from "react";
import { BRAND, CRACK, LOADING_ARC, MARK_COLORS, PATHS, PILL_TRANSFORM, type Theme } from "./brand";
import { MarkDefs, PillHalves, Smile, useSvgId } from "./MarkParts";
import "./logo-animations.css";

interface MarkProps {
  theme?: Theme;
  size?: number;
  /** Accessible name. Pass "" for a decorative mark next to visible text. */
  title?: string;
}

function a11y(title: string) {
  return title ? { role: "img", "aria-label": title } : { "aria-hidden": true };
}

/** Static logo mark. */
export function AutoPharmMark({ theme = "light", size = 96, title = "AutoPharm" }: MarkProps) {
  const id = useSvgId("m");
  const c = MARK_COLORS[theme];
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" {...a11y(title)}>
      <defs><MarkDefs id={id} /></defs>
      <PillHalves id={id} colors={c} />
      <Smile colors={c} />
    </svg>
  );
}

const pts = (p: ReadonlyArray<readonly [number, number]>) => p.map(([x, y]) => `${x},${y}`).join(" ");
const CRACK_A = pts([[-14, -14], ...CRACK, [-14, 134]]);
const CRACK_B = pts([[134, -14], [134, 134], ...[...CRACK].reverse()]);

/**
 * Cracked mark. `animated` plays the error animation once (shake → crack) and holds the cracked state.
 * Remount (change `key`) to replay.
 */
export function CrackedMark({ theme = "light", size = 96, title = "Error", animated = false, alignWithStaticMark = false }: MarkProps & { animated?: boolean; alignWithStaticMark?: boolean }) {
  const id = useSvgId("cr");
  const c = MARK_COLORS[theme];
  const whole = (suffix: string) => (
    <>
      <defs><MarkDefs id={id + suffix} /></defs>
      <PillHalves id={id + suffix} colors={c} />
      <Smile colors={c} />
    </>
  );
  const hair = (points: string) => (
    <polyline className={animated ? "er-hair" : undefined} points={points} fill="none" stroke="#000" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
  );
  const hairMask = (mid: string, lines: ReactNode) => (
    <mask id={mid} maskUnits="userSpaceOnUse" x={-14} y={-14} width={148} height={148}>
      <rect x={-14} y={-14} width={148} height={148} fill="#fff" />
      {lines}
    </mask>
  );
  const pieceA = animated ? { className: "er-a" } : { transform: "translate(-5 2) rotate(-4 40 60)" };
  const pieceB = animated ? { className: "er-b" } : { transform: "translate(5 -2) rotate(4 70 60)" };
  return (
    <svg className={animated ? "anim" : undefined} width={size} height={size} viewBox={alignWithStaticMark ? "0 0 120 120" : "-14 -14 148 148"} overflow={alignWithStaticMark ? "visible" : undefined} {...a11y(title)}>
      <defs>
        <clipPath id={`${id}-a`}><polygon points={CRACK_A} /></clipPath>
        <clipPath id={`${id}-b`}><polygon points={CRACK_B} /></clipPath>
        {hairMask(`${id}-ha`, <>{hair("41,31 34,35 29,34 24,38")}{hair("52,63 45,68 41,67")}</>)}
        {hairMask(`${id}-hb`, <>{hair("55,55 62,51 67,53 73,49")}{hair("61,72 67,75 71,73")}</>)}
      </defs>
      <g className={animated ? "er-shake" : undefined}>
        {animated && <g className="er-intact">{whole("i")}</g>}
        <g className={animated ? "er-pieces" : undefined}>
          <g {...pieceA}><g clipPath={`url(#${id}-a)`}><g mask={`url(#${id}-ha)`}>{whole("a")}</g></g></g>
          <g {...pieceB}><g clipPath={`url(#${id}-b)`}><g mask={`url(#${id}-hb)`}>{whole("b")}</g></g></g>
          <polygon className={animated ? "er-chip" : undefined} points="47,41 52,43 50,48 46,46" fill={c.pharm} />
          <polygon className={animated ? "er-chip" : undefined} points="58,74 62,76 59,80" fill={c.auto} />
          <polygon className={animated ? "er-chip" : undefined} points="64,92 68,94 65,97" fill={c.pharm} />
        </g>
      </g>
    </svg>
  );
}

/** Logo reveal: smile draws → halves snap together → circuits draw together → `children` (wordmark) fades in. 2.4 s. */
export function LogoReveal({ theme = "light", size = 96, title = "AutoPharm", children }: MarkProps & { children?: ReactNode }) {
  const id = useSvgId("rv");
  const c = MARK_COLORS[theme];
  return (
    <span className="anim" style={{ display: "flex", alignItems: "center", gap: size * 0.21 }}>
      <svg width={size} height={size} viewBox="0 0 120 120" {...a11y(children ? "" : title)}>
        <defs><MarkDefs id={id} animPrefix="rv-" /></defs>
        <PillHalves id={id} colors={c} autoClass="rv-auto" pharmClass="rv-pharm" />
        <Smile colors={c} className="rv-smile" pathLength={1} />
      </svg>
      {children && <span className="rv-word">{children}</span>}
    </span>
  );
}

/** Loading spinner: the smile contracts, spins around the pill while over-expanding, then settles. Loops. */
export function LoadingMark({ theme = "light", size = 48, title = "Loading", alignWithStaticMark = false }: MarkProps & { alignWithStaticMark?: boolean }) {
  const id = useSvgId("ld");
  const c = MARK_COLORS[theme];
  const a = LOADING_ARC;
  return (
    <svg className="anim" width={size} height={size} viewBox={alignWithStaticMark ? "0 0 120 120" : "-18 -18 120 120"} overflow={alignWithStaticMark ? "visible" : undefined} {...(title ? { role: "status", "aria-label": title } : { "aria-hidden": true })}>
      <defs><MarkDefs id={id} /></defs>
      <circle className="ld-arc" cx={a.cx} cy={a.cy} r={a.r} pathLength={360} fill="none" stroke={c.pharm} strokeWidth={7.56} strokeLinecap="round" />
      <PillHalves id={id} colors={c} />
    </svg>
  );
}

/** Success: the pill nods and the smile widens into a grin, then settles. 1.3 s. */
export function SuccessMark({ theme = "light", size = 96, title = "Success" }: MarkProps) {
  const id = useSvgId("sc");
  const c = MARK_COLORS[theme];
  return (
    <svg className="anim" width={size} height={size} viewBox="0 0 120 120" {...a11y(title)}>
      <defs><MarkDefs id={id} /></defs>
      <g className="sc-all">
        <g className="sc-nod"><PillHalves id={id} colors={c} /></g>
        <Smile colors={c} className="sc-smile" />
      </g>
    </svg>
  );
}

/** Sad: opposite of Success. The smile flattens into a frown while the pill droops; holds the sad state. 1.6 s.
 *  For cancelled/expired orders and failed attempts (not system errors: use CrackedMark for those). */
export function SadMark({ theme = "light", size = 96, title = "Cancelled" }: MarkProps) {
  const id = useSvgId("sd");
  const colors = MARK_COLORS[theme];
  const c = {
    auto: `var(--have-sad-auto, ${colors.auto})`,
    pharm: `var(--have-sad-pharm, ${colors.pharm})`,
  };
  return (
    <svg className="anim" width={size} height={size} viewBox="0 0 120 120" {...a11y(title)}>
      <defs><MarkDefs id={id} /></defs>
      <g className="sd-mood">
        <g className="sd-droop"><PillHalves id={id} colors={c} /></g>
        <Smile colors={c} className="sd-smile" />
        <g transform={PILL_TRANSFORM}>
          {/* Fallback frown for browsers without CSS d:path() (Safari) and for reduced motion */}
          <path className="sd-frown" d={PATHS.frown} fill="none" stroke={c.pharm} strokeWidth={9} strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

/** Kiosk attract-screen mark: slow float, tilt, smile "breath", circuit pulse. Loops. */
export function IdleMark({ theme = "dark", size = 240, title = "H.A.V.E" }: MarkProps) {
  const id = useSvgId("id");
  const c = MARK_COLORS[theme];
  return (
    <svg className="anim" width={size} height={size} viewBox="0 0 120 120" {...a11y(title)}>
      <defs><MarkDefs id={id} animPrefix="id-" /></defs>
      <g className="id-float">
        <g className="id-tilt"><PillHalves id={id} colors={c} /></g>
        <Smile colors={c} className="id-smile" />
      </g>
    </svg>
  );
}

/* ---------- Wordmarks ---------- */
export function AutoPharmWordmark({ theme = "light", fontSize = 60 }: { theme?: Theme; fontSize?: number }) {
  const dark = theme === "dark";
  return (
    <span style={{ fontFamily: BRAND.fontFamily, fontSize, lineHeight: 1, letterSpacing: "-0.03em", whiteSpace: "nowrap" }}>
      <span style={{ fontWeight: 500, color: dark ? BRAND.lavenderOnDark : BRAND.purple }}>Auto</span>
      <span style={{ fontWeight: 800, color: dark ? "#fff" : BRAND.ink }}>Pharm</span>
    </span>
  );
}

export function HaveWordmark({ theme = "light", fontSize = 60, tagline = true }: { theme?: Theme; fontSize?: number; tagline?: boolean }) {
  const dark = theme === "dark";
  const d = Math.round(fontSize * 0.17);
  const dot = (
    <span aria-hidden="true" style={{ display: "inline-block", width: d, height: d, borderRadius: Math.max(2, Math.floor(d / 4)), background: dark ? BRAND.lavenderOnDark : BRAND.purple, margin: `0 ${Math.round(fontSize * 0.07)}px` }} />
  );
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 12 }}>
      <span aria-label="H.A.V.E" style={{ fontFamily: BRAND.fontFamily, fontSize, fontWeight: 800, lineHeight: 1, letterSpacing: "0.01em", color: dark ? "#fff" : BRAND.ink, whiteSpace: "nowrap" }}>
        H{dot}A{dot}V{dot}E
      </span>
      {tagline && (
        <span style={{ fontFamily: BRAND.fontFamily, fontSize: 12, fontWeight: 600, letterSpacing: "0.16em", color: dark ? BRAND.mutedOnDark : BRAND.muted, whiteSpace: "nowrap" }}>
          HEALTH ACCESS &amp; VENDING EVERYWHERE
        </span>
      )}
    </span>
  );
}
