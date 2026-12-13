import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { addMonths, monthGrid, monthLabel, WEEKDAYS } from '../lib/date';
import type { CalItem } from '../lib/types';

export interface CalendarProps {
  month: string;
  onMonthChange: (m: string) => void;
  selected: string;
  onSelect: (d: string) => void;
  onDoubleTap?: (d: string) => void;
  itemsByDate: Map<string, CalItem[]>;
  hearts?: Set<string>;
  onHeart?: (d: string) => void;
  counts?: Map<string, number>;
  today: string;
  /** 複数選択モード（コピー先の選択など） */
  multi?: Set<string>;
  compact?: boolean;
}

const DURATION = 260;

export function Calendar(p: CalendarProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0); // px
  const [animating, setAnimating] = useState(false);
  const drag = useRef<{ x: number; y: number; t: number; active: boolean; decided: boolean; horizontal: boolean; id: number } | null>(null);
  const movedRef = useRef(false);
  const lastTap = useRef<{ d: string; t: number } | null>(null);
  const pendingMonth = useRef<string | null>(null);

  const width = () => wrapRef.current?.clientWidth ?? 320;

  /** dir: +1 = 翌月, -1 = 前月 */
  const slide = (dir: 1 | -1) => {
    if (animating) return; // 連打防止
    setAnimating(true);
    pendingMonth.current = addMonths(p.month, dir);
    setOffset(-dir * width());
  };

  const finish = () => {
    if (!pendingMonth.current) {
      setAnimating(false);
      return;
    }
    const next = pendingMonth.current;
    pendingMonth.current = null;
    // 同じレンダーで月と位置を戻すため、ちらつかない
    setAnimating(false);
    setOffset(0);
    p.onMonthChange(next);
  };

  // transitionend が来ない環境の保険
  useEffect(() => {
    if (!animating) return;
    const t = setTimeout(finish, DURATION + 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animating, offset]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (animating || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), active: true, decided: false, horizontal: false, id: e.pointerId };
    movedRef.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d?.active || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.decided) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.decided = true;
      d.horizontal = Math.abs(dx) > Math.abs(dy);
      if (d.horizontal) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (!d.horizontal) return;
    movedRef.current = true;
    setOffset(dx);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.horizontal) return;
    const dx = e.clientX - d.x;
    const v = dx / Math.max(1, performance.now() - d.t); // px/ms
    const w = width();
    if (Math.abs(dx) > w * 0.22 || Math.abs(v) > 0.5) {
      setAnimating(true);
      pendingMonth.current = addMonths(p.month, dx < 0 ? 1 : -1);
      setOffset(dx < 0 ? -w : w);
    } else {
      setAnimating(true);
      setOffset(0);
    }
  };

  const tap = (d: string) => {
    if (movedRef.current) return;
    const now = performance.now();
    if (p.onDoubleTap && lastTap.current && lastTap.current.d === d && now - lastTap.current.t < 380) {
      lastTap.current = null;
      p.onDoubleTap(d);
      return;
    }
    lastTap.current = { d, t: now };
    p.onSelect(d);
  };

  const months = [addMonths(p.month, -1), p.month, addMonths(p.month, 1)];

  // 画面幅が変わったときに位置ずれを防ぐ
  useLayoutEffect(() => {
    const onResize = () => !animating && setOffset(0);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [animating]);

  return (
    <div className={`calendar ${p.compact ? 'compact' : ''}`}>
      <div className="cal-head">
        <button className="cal-nav" aria-label="前の月" onClick={() => slide(-1)} disabled={animating}>‹</button>
        <h2 className="cal-title">{monthLabel(p.month)}</h2>
        <button className="cal-nav" aria-label="次の月" onClick={() => slide(1)} disabled={animating}>›</button>
      </div>
      <div className="cal-weekdays">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>{w}</span>
        ))}
      </div>
      <div
        className="cal-viewport"
        ref={wrapRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="cal-track"
          style={{
            transform: `translate3d(calc(-33.3333% + ${offset}px), 0, 0)`,
            transition: animating ? `transform ${DURATION}ms cubic-bezier(.22,.8,.3,1)` : 'none',
          }}
          onTransitionEnd={(e) => e.target === e.currentTarget && finish()}
        >
          {months.map((m) => (
            <MonthGrid key={m} {...p} month={m} onTap={tap} />
          ))}
        </div>
      </div>
    </div>
  );
}

function MonthGrid(p: CalendarProps & { onTap: (d: string) => void }) {
  const cells = monthGrid(p.month);
  return (
    <div className="cal-grid" style={{ gridTemplateRows: `repeat(${cells.length / 7}, auto)` }}>
      {cells.map((d) => {
        const inMonth = d.slice(0, 7) === p.month;
        const items = p.itemsByDate.get(d) ?? [];
        const hasPractice = items.some((i) => i.kind === 'practice');
        const others = items.filter((i) => i.kind !== 'practice');
        const hasEvent = others.some((i) => i.kind === 'event');
        const hearted = p.hearts?.has(d) ?? false;
        const count = p.counts?.get(d);
        const w = new Date(d + 'T00:00:00Z').getUTCDay();
        const cls = [
          'cal-cell',
          inMonth ? '' : 'out',
          d === p.today ? 'today' : '',
          d === p.selected ? 'selected' : '',
          hasPractice ? 'practice' : '',
          hasEvent ? 'event' : '',
          p.multi?.has(d) ? 'picked' : '',
          w === 0 ? 'sun' : w === 6 ? 'sat' : '',
        ].join(' ');
        const label = items.length >= 2 ? `${items.length}件` : others.length === 1 ? (others[0].kind === 'event' ? others[0].title : 'メモ') : '';
        return (
          <div key={d} className={cls} role="button" tabIndex={0} aria-label={`${d}${hasPractice ? ' 練習あり' : ''}${items.length ? ` ${items.length}件` : ''}`}
            onClick={() => p.onTap(d)}
            onKeyDown={(e) => e.key === 'Enter' && p.onTap(d)}
          >
            <span className="cal-day">{Number(d.slice(8))}</span>
            {label && <span className="cal-label">{label}</span>}
            {hasPractice && count !== undefined && count > 0 && <span className="cal-count" aria-label={`${count}人`}>{count}人</span>}
            {p.onHeart && (
              <button
                className={`heart ${hearted ? 'on' : ''}`}
                aria-label={hearted ? '参加予定を外す' : '参加予定にする'}
                aria-pressed={hearted}
                onClick={(e) => {
                  e.stopPropagation();
                  p.onHeart!(d);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 2.9 4.8 6.6 4.5c2.1-.2 3.9 1 5.4 2.8 1.5-1.8 3.3-3 5.4-2.8 3.7.3 5.7 4.1 4.2 7.4C19.5 16.4 12 21 12 21z" />
                </svg>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
