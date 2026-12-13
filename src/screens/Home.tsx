import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { Calendar } from '../components/Calendar';
import { ScheduleEditor } from '../components/ScheduleEditor';
import { NewsList } from './News';
import { mdw } from '../lib/date';
import { pruneNews, scheduleNews } from '../lib/news';
import { useDialogs } from '../ui/dialogs';
import type { CalItem, Practice } from '../lib/types';

export function useItemsByDate() {
  const { data } = useApp();
  return useMemo(() => {
    const map = new Map<string, CalItem[]>();
    for (const it of data.schedules) {
      const list = map.get(it.date) ?? [];
      list.push(it);
      map.set(it.date, list);
    }
    const order = { practice: 0, event: 1, memo: 2 };
    for (const list of map.values()) list.sort((a, b) => order[a.kind] - order[b.kind]);
    return map;
  }, [data.schedules]);
}

export function Home() {
  const app = useApp();
  const { data, today, isAdmin, backend } = app;
  const { confirm } = useDialogs();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [editor, setEditor] = useState<{ date: string; item?: CalItem; copyFrom?: Practice } | null>(null);
  const itemsByDate = useItemsByDate();
  const myState = data.memberStates[backend.myUid];
  const hearts = useMemo(() => new Set(myState?.rsvps ?? []), [myState]);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const st of Object.values(data.memberStates)) {
      for (const d of st.rsvps) if (d > today) c.set(d, (c.get(d) ?? 0) + 1);
      for (const [d, r] of Object.entries(st.checkins)) if (d <= today && (r.status === 'in' || r.status === 'out')) c.set(d, (c.get(d) ?? 0) + 1);
    }
    return c;
  }, [data.memberStates, today]);

  const toggleHeart = (d: string) =>
    app.run(() =>
      backend.updateMyState((s) => ({ ...s, rsvps: s.rsvps.includes(d) ? s.rsvps.filter((x) => x !== d) : [...s.rsvps, d].sort() })),
    );

  const dayItems = itemsByDate.get(selected) ?? [];
  const news = pruneNews(data.news);

  const remove = async (item: CalItem) => {
    const msg =
      item.kind === 'practice' ? '本当にこの練習日程を削除しますか？' : item.kind === 'event' ? `イベント「${item.title}」を本当に削除しますか？` : 'このメモを本当に削除しますか？';
    if (!(await confirm(msg))) return;
    await app.run(
      () =>
        backend.updateShared({
          schedules: (list) => list.filter((x) => x.id !== item.id),
          ...(item.kind === 'practice' ? { news: (n) => pruneNews([scheduleNews('deleted', [item.date], app.me.name), ...n]) } : {}),
        }),
      '削除しました',
    );
  };

  return (
    <div className="home">
      <section className="card cal-card">
        <Calendar
          month={month}
          onMonthChange={setMonth}
          selected={selected}
          onSelect={setSelected}
          onDoubleTap={isAdmin ? (d) => { setSelected(d); setEditor({ date: d }); } : undefined}
          itemsByDate={itemsByDate}
          hearts={hearts}
          onHeart={toggleHeart}
          counts={counts}
          today={today}
        />
        <div className="legend">
          <span><i className="lg practice" />練習</span>
          <span><i className="lg event" />イベント</span>
          <span><i className="lg today" />今日</span>
          <span><i className="lg heart" />参加予定</span>
          {isAdmin && <span className="muted">日付をダブルタップで登録</span>}
        </div>
      </section>

      <section className="card day-card">
        <div className="day-head">
          <h2>{mdw(selected)}</h2>
          <div className="row">
            <button className={`heart-btn ${hearts.has(selected) ? 'on' : ''}`} onClick={() => toggleHeart(selected)} aria-pressed={hearts.has(selected)}>
              {hearts.has(selected) ? '♥ 参加予定' : '♡ 参加予定にする'}
            </button>
            {isAdmin && <button className="btn small primary" onClick={() => setEditor({ date: selected })}>＋ 登録</button>}
          </div>
        </div>
        {dayItems.length === 0 ? (
          <p className="muted">予定はありません。</p>
        ) : (
          <ul className="day-items">
            {dayItems.map((it) => (
              <li key={it.id} className={`day-item ${it.kind}`}>
                <div className="day-item-main">
                  {it.kind === 'practice' && (
                    <>
                      <div className="tag practice">練習</div>
                      <div className="strong">{it.title}</div>
                      <div>{it.start}–{it.end} ・ {it.place}</div>
                      {it.memo && <div className="muted">{it.memo}</div>}
                      <div className="muted small">参加予定・参加 {counts.get(it.date) ?? 0} 人</div>
                    </>
                  )}
                  {it.kind === 'event' && (
                    <>
                      <div className="tag event">イベント</div>
                      <div className="strong">{it.title}</div>
                      <div>{it.time}{it.place && ` ・ ${it.place}`}</div>
                      {it.description && <div className="muted">{it.description}</div>}
                    </>
                  )}
                  {it.kind === 'memo' && (
                    <>
                      <div className="tag memo">メモ</div>
                      <div>{it.body}</div>
                    </>
                  )}
                </div>
                {isAdmin && (
                  <div className="day-item-actions">
                    <button className="btn small" onClick={() => setEditor({ date: it.date, item: it })}>編集</button>
                    {it.kind === 'practice' && <button className="btn small" onClick={() => setEditor({ date: it.date, copyFrom: it })}>コピー</button>}
                    <button className="btn small danger-outline" onClick={() => remove(it)}>削除</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>NEWS</h2>
          <button className="link" onClick={() => app.openPage('news')}>一覧へ</button>
        </div>
        <NewsList news={news} limit={10} onAll={() => app.openPage('news')} />
      </section>

      {editor && <ScheduleEditor {...editor} close={() => setEditor(null)} />}
    </div>
  );
}
