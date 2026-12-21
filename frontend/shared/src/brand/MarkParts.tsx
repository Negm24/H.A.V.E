import { useId } from "react";
import { type MarkColors, PATHS, PILL_TRANSFORM } from "./brand";

/** useId() returns ":r0:"-style ids; colons break url(#…) references. */
export function useSvgId(prefix: string): string {
  return prefix + useId().replace(/[^a-zA-Z0-9_-]/g, "");
}

interface DefsProps {
  id: string;
  /** Adds animation class hooks (prefix + "line" / "node") to the circuit cuts. */
  animPrefix?: string;
}

/** Masks that cut the circuit traces and the prescription sheet out of the halves. */
export function MarkDefs({ id, animPrefix }: DefsProps) {
  const lineCls = animPrefix ? `${animPrefix}line` : undefined;
  const nodeCls = animPrefix ? `${animPrefix}node` : undefined;
  return (
    <>
      <mask id={`${id}-ck`} maskUnits="userSpaceOnUse" x={-20} y={-20} width={160} height={160}>
        <rect x={-20} y={-20} width={160} height={160} fill="#fff" />
        <g fill="none" stroke="#000" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
          {PATHS.circuits.map((d) => (
            <path key={d} className={lineCls} pathLength={animPrefix ? 1 : undefined} d={d} />
          ))}
        </g>
        <g fill="#000">
          {PATHS.circuitNodes.map((n) => (
            <circle key={n.cx} className={nodeCls} cx={n.cx} cy={n.cy} r={4} />
          ))}
        </g>
      </mask>
      <mask id={`${id}-rx`} maskUnits="userSpaceOnUse" x={-20} y={-20} width={160} height={160}>
        <rect x={-20} y={-20} width={160} height={160} fill="#fff" />
        <g fill="none" stroke="#000" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <rect x={69} y={46} width={28} height={28} rx={4} />
          <path d="M76 53 V68" />
          <path d="M82 53 V68" />
          <path d="M88 60 V68" />
        </g>
        <rect x={86.5} y={51.5} width={5} height={5} rx={1} fill="#000" />
      </mask>
    </>
  );
}

interface PartProps {
  id: string;
  colors: MarkColors;
  autoClass?: string;
  pharmClass?: string;
}

export function PillHalves({ id, colors, autoClass, pharmClass }: PartProps) {
  return (
    <g transform={PILL_TRANSFORM}>
      <path className={autoClass} d={PATHS.autoHalf} fill={colors.auto} mask={`url(#${id}-ck)`} />
      <path className={pharmClass} d={PATHS.pharmHalf} fill={colors.pharm} mask={`url(#${id}-rx)`} />
    </g>
  );
}

export function Smile({ colors, className, pathLength }: { colors: MarkColors; className?: string; pathLength?: number }) {
  return (
    <g transform={PILL_TRANSFORM}>
      <path className={className} pathLength={pathLength} d={PATHS.smile} fill="none" stroke={colors.pharm} strokeWidth={9} strokeLinecap="round" />
    </g>
  );
}
