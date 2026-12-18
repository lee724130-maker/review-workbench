import React from 'react';

function rng(seed: number) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function SteppedChart() {
  const W = 760, H = 300, L = 44, R = 16, T = 18, B = 38;
  const r = rng(20261217), n = 46, pts: [number, number][] = [];
  let v = 2;
  for (let i = 0; i < n; i++) {
    v += r() * 2.1 + .15;
    if (i === 12 || i === 27 || i === 38) v += 3.5;
    pts.push([L + i * (W - L - R) / (n - 1), H - B - v * (H - T - B) / 54]);
  }
  const cmp: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    cmp.push([L + i * (W - L - R) / (n - 1), H - B - (38 - Math.sin(t * Math.PI) * 26 + r() * 3) * (H - T - B) / 54]);
  }
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const cpath = cmp.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const area = path + ` L ${pts[n - 1][0].toFixed(1)} ${H - B} L ${L} ${H - B} Z`;
  const labels = ['afaafa', '电科技', '核聚变', '锶傲AI', 'CPO', 'AI应用'];
  const dots = pts.filter((_, i) => i % 5 === 0 || i === n - 1).map((p, i) =>
    `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.4" fill="#2f6fd0"/>` +
    (i % 3 === 0 ? `<text x="${p[0].toFixed(1)}" y="${(p[1] - 8).toFixed(1)}" font-size="8.5" fill="#9aa2b1" text-anchor="middle">${labels[Math.floor(i / 3) % 6]}</text>` : '')
  ).join('');
  const hours = ['09:30', '10:30', '11:30/13:00', '14:00', '15:00'];
  const xt = hours.map((h, i) => `<text x="${L + i * (W - L - R) / (hours.length - 1)}" y="${H - 16}" font-size="9.5" fill="#9aa2b1" text-anchor="middle">${h}</text>`).join('');
  const yt = [0, 20, 40, 60].map((val, i) => `<text x="${L - 8}" y="${H - B - i * (H - T - B) / 3 + 3}" font-size="9.5" fill="#9aa2b1" text-anchor="end">${val}</text>`).join('');
  const grid = [0, 1, 2, 3].map(i => `<line x1="${L}" x2="${W - R}" y1="${H - B - i * (H - T - B) / 3}" y2="${H - B - i * (H - T - B) / 3}" stroke="#eef0f4"/>`).join('');
  return <div className="chart-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="时序地位曲线">
      {grid}{yt}{xt}
      <path d={area} fill="#2f6fd0" opacity=".05" />
      <path d={cpath} fill="none" stroke="#c9ced8" strokeWidth="1.3" strokeDasharray="5 4" />
      <path d={path} fill="none" stroke="#2f6fd0" strokeWidth="1.8" strokeLinejoin="round" />
      <g dangerouslySetInnerHTML={{ __html: dots }} />
    </svg>
    <div className="legend"><span><i style={{ background: '#2f6fd0' }} />当日累计涨幅</span><span><i style={{ background: '#c9ced8' }} />指数对照</span></div>
  </div>;
}

export function Spark({ seed, k }: { seed: number; k: number }) {
  const W = 180, H = 26, r = rng(seed), n = 16, pts: [number, number][] = [];
  let v = H - 6;
  for (let i = 0; i < n; i++) { v -= (r() - .3) * 4 * k; v = Math.max(4, Math.min(H - 4, v)); pts.push([i * (W / (n - 1)), v]); }
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return <svg viewBox={`0 0 ${W} ${H}`}>
    <path d={d} fill="none" stroke="#c9ced8" strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx={pts[n - 1][0].toFixed(1)} cy={pts[n - 1][1].toFixed(1)} r="2" fill="#d5343c" />
  </svg>;
}

export function NasdaqChart() {
  const W = 360, H = 150, L = 38, R = 10, T = 14, B = 24, r = rng(77), n = 67, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    let y = 20 + Math.sin(t * 7) * 8 + (r() - .5) * 6;
    if (t > .45) y += (t - .45) * 70;
    if (t > .75) y -= (t - .75) * 90;
    pts.push([L + t * (W - L - R), H - B - y]);
  }
  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const grid = [0, 1, 2].map(i => `<line x1="${L}" x2="${W - R}" y1="${T + i * (H - T - B) / 2}" y2="${T + i * (H - T - B) / 2}" stroke="#eef0f4"/>`).join('');
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="纳斯达克综合近67个交易日">
    <g dangerouslySetInnerHTML={{ __html: grid }} />
    <path d={d} fill="none" stroke="#12924a" strokeWidth="1.6" strokeLinejoin="round" />
    <text x={L} y={H - 6} fontSize="9" fill="#9aa2b1">2026-09-14</text>
    <text x={W - R} y={H - 6} fontSize="9" fill="#9aa2b1" textAnchor="end">2026-12-16</text>
    <text x={L} y={T + 8} fontSize="9" fill="#9aa2b1">27,723</text>
    <text x={L} y={H - B - 2} fontSize="9" fill="#9aa2b1">22,519</text>
  </svg>;
}
