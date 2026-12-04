import React, { useState } from 'react';
import type { TrafficBucket } from '../types';

interface AnalyticsChartsProps {
  buckets: TrafficBucket[];
}

/**
 * Interactive SVG traffic & latency visualization charts with tabular-nums tooltips.
 */
export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({ buckets }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!buckets || buckets.length === 0) {
    return (
      <div className="border border-zinc-800 bg-[#111114] rounded-xl p-8 text-center text-xs text-zinc-500">
        No traffic telemetry buckets recorded yet.
      </div>
    );
  }

  const width = 680;
  const height = 210;
  const padX = 36;
  const padY = 20;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const maxReq = Math.max(...buckets.map((b) => b.requests), 100);
  const maxLatency = Math.max(...buckets.map((b) => b.p99Ms), 40);

  const reqPoints = buckets.map((b, idx) => {
    const x = padX + (idx / Math.max(1, buckets.length - 1)) * innerW;
    const y = padY + innerH - (b.requests / maxReq) * innerH;
    return { x, y, bucket: b };
  });

  const reqLinePath = reqPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const reqAreaPath = `${reqLinePath} L ${reqPoints[reqPoints.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${reqPoints[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`;

  const p50Path = buckets
    .map((b, idx) => {
      const x = padX + (idx / Math.max(1, buckets.length - 1)) * innerW;
      const y = padY + innerH - (b.p50Ms / maxLatency) * innerH;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const p95Path = buckets
    .map((b, idx) => {
      const x = padX + (idx / Math.max(1, buckets.length - 1)) * innerW;
      const y = padY + innerH - (b.p95Ms / maxLatency) * innerH;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const activeBucket = hoverIdx !== null ? buckets[hoverIdx] : buckets[buckets.length - 1];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      {/* Edge Request Throughput Chart */}
      <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Edge Request Throughput</h3>
            <p className="text-xs text-zinc-400">Hourly global PoP traffic volume</p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-sm font-semibold text-white">
              {activeBucket.requests.toLocaleString()} req/hr
            </div>
            <div className="text-[11px] text-zinc-400">
              {activeBucket.label} · {activeBucket.errors} errors
            </div>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 select-none">
          <defs>
            <linearGradient id="crimsonArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#DC2626" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#DC2626" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((t) => {
            const y = padY + innerH * (1 - t);
            return (
              <line
                key={t}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#27272A"
                strokeDasharray="3 3"
              />
            );
          })}

          <path d={reqAreaPath} fill="url(#crimsonArea)" />
          <path d={reqLinePath} fill="none" stroke="#EF4444" strokeWidth="2.2" />

          {reqPoints.map((pt, i) => (
            <g key={pt.bucket.timestamp}>
              <rect
                x={pt.x - innerW / buckets.length / 2}
                y={padY}
                width={innerW / buckets.length}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
              {hoverIdx === i && (
                <line
                  x1={pt.x}
                  y1={padY}
                  x2={pt.x}
                  y2={padY + innerH}
                  stroke="#52525B"
                  strokeWidth="1"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoverIdx === i ? 4.5 : 2.5}
                fill={hoverIdx === i ? '#FFFFFF' : '#EF4444'}
                stroke="#991B1B"
                strokeWidth="1.5"
              />
              {i % 2 === 0 && (
                <text
                  x={pt.x}
                  y={height - 4}
                  textAnchor="middle"
                  className="fill-zinc-500 text-[10px] font-mono"
                >
                  {pt.bucket.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Latency Distribution P50 / P95 */}
      <div className="border border-zinc-800 bg-[#111114] rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Global Edge Latency (P50 / P95)
            </h3>
            <p className="text-xs text-zinc-400">
              End-to-end TLS termination and origin response time
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-sm font-semibold text-white">
              P50 {activeBucket.p50Ms}ms · P95 {activeBucket.p95Ms}ms
            </div>
            <div className="text-[11px] text-zinc-400">
              Mobile {activeBucket.mobileUsers} · Desktop {activeBucket.desktopUsers}
            </div>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-52 select-none">
          {[0.25, 0.5, 0.75, 1].map((t) => {
            const y = padY + innerH * (1 - t);
            return (
              <line
                key={t}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#27272A"
                strokeDasharray="3 3"
              />
            );
          })}
          <path d={p95Path} fill="none" stroke="#F59E0B" strokeWidth="2" />
          <path d={p50Path} fill="none" stroke="#10B981" strokeWidth="2" />

          {buckets.map((b, i) => {
            const x = padX + (i / Math.max(1, buckets.length - 1)) * innerW;
            return (
              <g key={b.timestamp}>
                <rect
                  x={x - innerW / buckets.length / 2}
                  y={padY}
                  width={innerW / buckets.length}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
                {i % 2 === 0 && (
                  <text
                    x={x}
                    y={height - 4}
                    textAnchor="middle"
                    className="fill-zinc-500 text-[10px] font-mono"
                  >
                    {b.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        <div className="flex items-center gap-6 mt-2 text-xs text-zinc-400 font-mono">
          <span className="flex items-center gap-2">
            <span className="w-3 h-0.5 bg-emerald-500 inline-block" /> P50 Median (ms)
          </span>
          <span className="flex items-center gap-2">
            <span className="w-3 h-0.5 bg-amber-500 inline-block" /> P95 Tail (ms)
          </span>
        </div>
      </div>
    </div>
  );
};
