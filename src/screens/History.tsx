import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../state';
import { computeHistory, type MonthStat } from '../lib/history';
import { monthLabel } from '../lib/date';

export function History() {
  const app = useApp();
  const h = useMemo(() => computeHistory(app.data, app.backend.myUid, app.today), [app.data, app.backend.myUid, app.today]);
  const [mode, setMode] = useState<'short' | 'long'>('short');
  const diff = h.thisMonth - h.prevMonth;
  const rateDiff = h.rate !== null && h.prevRate !== null ? h.rate - h.prevRate : null;

  return (
    <div className="stack history">
      <section className="card">
        <h1 className="h2">参加履歴</h1>
        <p className="muted small">{app.me.name} さん ・ {monthLabel(app.today.slice(0, 7))}時点</p>
      </section>
      <div className="stat-cards">
        <Stat icon="📅" label="今月の参加" value={h.thisMonth} unit="回" badge={diff === 0 ? '±0' : diff > 0 ? `UP +${diff}` : `DOWN ${diff}`} tone={diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'} />
        <Stat icon="📊" label="今月の参加率" value={h.rate ?? '—'} unit={h.rate === null ? '' : '%'} badge={rateDiff === null ? '—' : rateDiff === 0 ? '±0' : rateDiff > 0 ? `UP +${rateDiff}` : `DOWN ${rateDiff}`} tone={rateDiff && rateDiff > 0 ? 'up' : rateDiff && rateDiff < 0 ? 'down' : 'flat'} />
        <Stat icon="🏆" label="累計参加" value={h.total} unit="回" badge={`${h.rank}位/${h.memberCount}人`} tone="rank" />
      </div>
      <section className="card">
        <div className="section-head">
          <h2>{mode === 'short' ? 'SHORT（月別）' : 'LONG（季節別）'}</h2>
          <div className="seg mini">
            <button className={mode === 'short' ? 'on' : ''} onClick={() => setMode('short')}>SHORT</button>
            <button className={mode === 'long' ? 'on' : ''} onClick={() => setMode('long')}>LONG</button>
          </div>
        </div>
        <div className="chart-legend">
          <span><i className="bar-key mine" />あなた</span>
          <span><i className="bar-key avg" />サークル平均</span>
        </div>
        <BarChart key={mode} items={mode === 'short' ? h.months : h.seasons} visible={mode === 'short' ? 6 : 4} />
        <p className="muted small">
          {mode === 'short' ? '右端が今月です。' : '春 3–5 月・夏 6–8 月・秋 9–11 月・冬 12–2 月で集計しています。'}
          左へスワイプすると過去、右へスワイプすると新しい側へ移動します。
          {app.backend.mode === 'demo' && ' デモのグラフはサンプルデータです。'}
        </p>
      </section>
    </div>
  );
}

function Stat({ icon, label, value, unit, badge, tone }: { icon: string; label: string; value: number | string; unit: string; badge: string; tone: string }) {
  return (
    <div className="stat">
      <div className="stat-top">
        <span className="stat-icon" aria-hidden>{icon}</span>
        <span className={`stat-badge ${tone}`}>{badge}</span>
      </div>
      <div className="stat-value"><b>{value}</b><small>{unit}</small></div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

/**
 * 連続横スクロールの棒グラフ。
 * 仕様: 指を左へ動かすと過去側（左）へ、右へ動かすと新しい側（右）へ移動する。
 */
function BarChart({ items, visible }: { items: MonthStat[]; visible: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; lastX: number; lastT: number; v: number; horizontal: boolean | null; id: number } | null>(null);
  const raf = useRef(0);
  const max = Math.max(1, ...items.map((i) => Math.max(i.mine, i.avg)));

  useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth; // 初期表示は最新（右端）
  }, [items]);

  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelAnimationFrame(raf.current);
    drag.current = { x: e.clientX, y: e.clientY, left: ref.current!.scrollLeft, lastX: e.clientX, lastT: performance.now(), v: 0, horizontal: null, id: e.pointerId };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.horizontal === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      d.horizontal = Math.abs(dx) > Math.abs(dy);
      if (d.horizontal) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (!d.horizontal) return;
    const t = performance.now();
    d.v = (e.clientX - d.lastX) / Math.max(1, t - d.lastT);
    d.lastX = e.clientX;
    d.lastT = t;
    ref.current!.scrollLeft = d.left + dx; // 指の向き = 移動の向き
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.horizontal) return;
    let v = d.v * 16; // px/frame
    const step = () => {
      if (!ref.current || Math.abs(v) < 0.4) return;
      ref.current.scrollLeft += v;
      v *= 0.93;
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  return (
    <div className="chart-scroll" ref={ref} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div className="chart-inner" style={{ width: `${(items.length / visible) * 100}%` }}>
        {items.map((it) => (
          <div key={it.key} className="chart-col" style={{ width: `${100 / items.length}%` }}>
            <div className="bars">
              <div className="bar mine" style={{ height: `${(it.mine / max) * 100}%` }}><span>{it.mine}</span></div>
              <div className="bar avg" style={{ height: `${(it.avg / max) * 100}%` }}><span>{it.avg}</span></div>
            </div>
            <div className="chart-label">{it.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
