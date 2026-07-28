'use client';

import { useEffect, useRef, useState } from 'react';

// Small hand-rolled SVG charts. No charting dependency: the shapes needed here
// are simple, and the repo already hand-rolls its UI.
//
// Palettes are the validated ones (see docs/dashboard-design.md):
//   ordinal blue  #86b6ef -> #5598e7 -> #2a78d6 -> #1c5cab -> #104281
//   status        good #0ca30c · warning #fab219 · critical #d03b3b
// Status colour never carries meaning alone -- every status mark ships with a
// text label, per the palette's icon+label rule.

export const ORDINAL = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#104281'];
export const STATUS = { good: '#0ca30c', warning: '#fab219', critical: '#d03b3b' };
const GRID = '#eaecf0';
const AXIS_TEXT = '#667085';

// ---------------------------------------------------------------- counters

// Tweens between values so a polled update reads as movement rather than a jump.
export function useTween(value: number, ms = 600) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const start = useRef(0);
  const raf = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (value === shown) return;
    from.current = shown;
    start.current = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start.current) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(from.current + (value - from.current) * eased));
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return shown;
}

export function Counter({ value }: { value: number }) {
  const shown = useTween(Number(value) || 0);
  return <>{shown.toLocaleString('en-IN')}</>;
}

// ---------------------------------------------------------------- stat tile

export function StatTile({
  label, value, hint, tone, suffix
}: { label: string; value: number | string; hint?: string; tone?: 'good' | 'warning' | 'critical'; suffix?: string }) {
  const numeric = typeof value === 'number';
  return (
    <div className={`viz-tile${tone ? ` tone-${tone}` : ''}`}>
      <div className="viz-tile-label">{label}</div>
      <div className="viz-tile-value">
        {numeric ? <Counter value={value as number} /> : value}{suffix}
      </div>
      {hint && <div className="viz-tile-hint">{hint}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- trend

// Single series over time -> area + line, one hue, no legend (the title names it).
export function TrendArea({ data, height = 210 }: { data: Array<{ day: string; n: number }>; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <div className="mini">No activity yet.</div>;

  const w = 640, h = height, padL = 30, padB = 22, padT = 10;
  const max = Math.max(1, ...data.map((d) => d.n));
  const x = (i: number) => padL + (i * (w - padL - 8)) / Math.max(1, data.length - 1);
  const y = (n: number) => padT + (1 - n / max) * (h - padT - padB);

  const line = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.n).toFixed(1)}`).join(' ');
  const area = `${line} L${x(data.length - 1).toFixed(1)},${h - padB} L${padL},${h - padB} Z`;
  const ticks = Array.from(new Set([0, Math.round(max / 2), max])).sort((a, b) => a - b);

  return (
    <div className="viz-wrap">
      <svg viewBox={`0 0 ${w} ${h}`} className="viz-svg" role="img" aria-label="Samples collected per day, last 14 days">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - 8} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth="1" />
            <text x={padL - 6} y={y(t) + 3} textAnchor="end" fontSize="9" fill={AXIS_TEXT}>{t}</text>
          </g>
        ))}
        <path d={area} fill="#2a78d6" opacity="0.12" />
        <path d={line} fill="none" stroke="#2a78d6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <circle key={d.day} cx={x(i)} cy={y(d.n)} r={hover === i ? 5 : 3}
            fill="#2a78d6" stroke="#ffffff" strokeWidth="2" />
        ))}
        {/* Hit targets wider than the marks. */}
        {data.map((d, i) => (
          <rect key={`h${d.day}`} x={x(i) - 12} y={0} width={24} height={h} fill="transparent"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
        {data.map((d, i) => (
          i % 3 === 0 ? <text key={`t${d.day}`} x={x(i)} y={h - 6} textAnchor="middle" fontSize="9" fill={AXIS_TEXT}>{d.day.slice(8)}/{d.day.slice(5, 7)}</text> : null
        ))}
      </svg>
      {hover !== null && (
        <div className="viz-tip" style={{ left: `${(x(hover) / w) * 100}%` }}>
          <strong>{data[hover].n}</strong> on {data[hover].day}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- bars

// Magnitude comparison -> horizontal bars, one hue stepped by rank position.
export function BarList({
  data, max: maxOverride, ordinal = true
}: { data: Array<{ label: string; n: number; tone?: keyof typeof STATUS }>; max?: number; ordinal?: boolean }) {
  const max = Math.max(1, maxOverride ?? Math.max(...data.map((d) => d.n)));
  return (
    <div className="viz-bars">
      {data.map((d, i) => (
        <div className="viz-bar-row" key={d.label}>
          <span className="viz-bar-label">{d.label}</span>
          <span className="viz-bar-track">
            <span
              className="viz-bar-fill"
              style={{
                width: `${Math.max(d.n ? 2 : 0, (d.n / max) * 100)}%`,
                background: d.tone ? STATUS[d.tone] : ordinal ? ORDINAL[Math.min(i, ORDINAL.length - 1)] : ORDINAL[2]
              }}
            />
          </span>
          <span className="viz-bar-value"><Counter value={d.n} /></span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- part-to-whole

// Ordered stages -> one horizontal stacked bar. 2px surface gap between segments.
export function StackedBar({
  segments, total
}: { segments: Array<{ label: string; n: number; color: string }>; total?: number }) {
  const sum = total ?? segments.reduce((a, s) => a + s.n, 0);
  if (!sum) return <div className="mini">Nothing recorded yet.</div>;
  return (
    <>
      <div className="viz-stack" role="img" aria-label={segments.map((s) => `${s.label} ${s.n}`).join(', ')}>
        {segments.filter((s) => s.n > 0).map((s) => (
          <span key={s.label} className="viz-stack-seg" style={{ flexGrow: s.n, background: s.color }} title={`${s.label}: ${s.n}`} />
        ))}
      </div>
      {/* Legend is always present for >=2 series, so identity is never colour-alone. */}
      <div className="viz-legend">
        {segments.map((s) => (
          <span key={s.label} className="viz-legend-item">
            <span className="viz-swatch" style={{ background: s.color }} aria-hidden="true" />
            {s.label}<strong>{s.n}</strong>
            {sum ? <em>{Math.round((s.n / sum) * 100)}%</em> : null}
          </span>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- meter

// A single ratio against a limit -> meter on the same ramp, not a 2-slice pie.
export function Meter({ label, value, of, tone }: { label: string; value: number; of: number; tone?: keyof typeof STATUS }) {
  const pct = of ? Math.round((value / of) * 1000) / 10 : 0;
  return (
    <div className="viz-meter">
      <div className="viz-meter-head">
        <span>{label}</span>
        <strong>{pct}%</strong>
      </div>
      <div className="viz-bar-track">
        <span className="viz-bar-fill" style={{ width: `${Math.min(100, pct)}%`, background: tone ? STATUS[tone] : ORDINAL[2] }} />
      </div>
      <div className="mini">{value.toLocaleString('en-IN')} of {of.toLocaleString('en-IN')}</div>
    </div>
  );
}
