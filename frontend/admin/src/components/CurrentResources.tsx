import { useEffect, useRef, useState } from 'react'
import type { AdminRecord } from '@have/shared/api/owner'
import { sampleTime } from '../app/hooks'

export function resourceValue(value: unknown, unit: '%' | 'MiB') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Not measured'
  return unit === '%' ? `${value.toFixed(1)}%` : `${(value / 1048576).toFixed(1)} MiB`
}

export function ResourceReading({ value, unit, decorative = false }: { value: number; unit: string; decorative?: boolean }) {
  const current = useRef(0);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const update = (now: number) => {
      const progress = motion.matches ? 1 : Math.max(0, Math.min(1, (now - start) / 2000));
      const eased = (1 - Math.cos(Math.PI * progress)) / 2;
      current.current = progress === 1 ? value : from + (value - from) * eased;
      setDisplay(current.current);
      if (progress < 1) frame = requestAnimationFrame(update);
    };
    update(start);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span aria-hidden={decorative || undefined}>{display.toFixed(1)}{unit}</span>;
}

export function CurrentResources({ sample, observedAt, memoryKey = 'memory_used_bytes' }: {
  sample: AdminRecord; observedAt: unknown; memoryKey?: 'memory_used_bytes' | 'memory_bytes'
}) {
  const cpu = sample.cpu_percent
  const ram = sample[memoryKey]
  return <section aria-label="Latest resource sample">
    <p className="admin-muted">Sampled {sampleTime(observedAt)}</p>
    <div className="dashboard-money">
      <div><span>CPU</span><strong>{typeof cpu === "number" && Number.isFinite(cpu) ? <ResourceReading value={cpu} unit="%" /> : "Not measured"}</strong></div>
      <div><span>RAM</span><strong>{typeof ram === "number" && Number.isFinite(ram) ? <ResourceReading value={ram / 1048576} unit=" MiB" /> : "Not measured"}</strong></div>
    </div>
  </section>
}
