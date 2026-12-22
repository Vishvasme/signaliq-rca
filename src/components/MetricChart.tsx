import React, { useState } from 'react';

interface MetricChartProps {
  values: number[];
  color?: string;
  threshold?: number | null;
  anomalyRanges?: Array<[number, number]>;
  height?: number;
  unit?: string;
  label?: string;
}

export function MetricChart({
  values,
  color = 'var(--ac)',
  threshold = null,
  anomalyRanges = [],
  height = 88,
  unit = '',
  label = 'Metric chart'
}: MetricChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [tipPos, setTipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  if (!values.length) return null;

  const w = 320;
  const h = height;
  const maxVal = Math.max(...values, threshold ?? 0) * 1.12;
  const minVal = Math.min(...values) * 0.88;
  const range = maxVal - minVal || 1;
  const x = (i: number) => (values.length === 1 ? w / 2 : (i / (values.length - 1)) * w);
  const y = (v: number) => h - 6 - ((v - minVal) / range) * (h - 12);

  const path = values
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
    .join('');

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const idx = Math.round(relX * (values.length - 1));
    setHoverIdx(idx);
    setTipPos({ x: Math.min(window.innerWidth - 170, e.clientX + 12), y: Math.max(12, e.clientY - 40) });
  };

  const hoveredVal = hoverIdx !== null ? values[hoverIdx] : null;
  const isBreached = hoveredVal !== null && threshold !== null && hoveredVal > threshold;

  return (
    <div style={{ position: 'relative', marginTop: 8 }}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        style={{ width: '100%', height, display: 'block', cursor: 'crosshair' }}
        role="img"
        aria-label={label}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {anomalyRanges.map(([start, end], idx) => (
          <rect
            key={idx}
            x={x(start)}
            y={0}
            width={Math.max(3, x(end) - x(start))}
            height={h}
            fill="var(--cr)"
            opacity={0.16}
          />
        ))}
        {threshold !== null && (
          <line
            x1={0}
            y1={y(threshold)}
            x2={w}
            y2={y(threshold)}
            stroke="var(--cr)"
            strokeDasharray="4 3"
            strokeWidth={1.1}
            opacity={0.78}
            vectorEffect="non-scaling-stroke"
          />
        )}
        <path d={`${path}L${w} ${h}L0 ${h}Z`} fill={color} opacity={0.11} />
        <path d={path} fill="none" stroke={color} strokeWidth={1.9} vectorEffect="non-scaling-stroke" />
        {hoverIdx !== null && (
          <>
            <line
              x1={x(hoverIdx)}
              y1={0}
              x2={x(hoverIdx)}
              y2={h}
              stroke="var(--t3)"
              strokeDasharray="2 2"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={x(hoverIdx)}
              cy={y(values[hoverIdx])}
              r={4}
              fill={isBreached ? 'var(--cr)' : color}
              stroke="var(--sf)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
      </svg>
      {hoverIdx !== null && hoveredVal !== null && (
        <div className="chart-tooltip" style={{ left: tipPos.x, top: tipPos.y }}>
          Sample <b>{hoverIdx + 1}/{values.length}</b> ·{' '}
          <span className="mono">
            {Number.isInteger(hoveredVal) ? hoveredVal : hoveredVal.toFixed(2)} {unit}
          </span>
          {isBreached && <span style={{ color: '#f87171', marginLeft: 6, fontWeight: 700 }}>ABNORMAL</span>}
        </div>
      )}
    </div>
  );
}
