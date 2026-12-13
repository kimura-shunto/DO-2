import { useMemo, useState } from 'react';
import { Modal } from '../ui/dialogs';
import { useApp } from '../state';
import { Calendar } from './Calendar';
import { mdw } from '../lib/date';
import { uid } from '../lib/crypto';
import { joinDates, pruneNews, scheduleNews } from '../lib/news';
import type { CalItem, EventItem, MemoItem, Practice } from '../lib/types';

type Kind = 'practice' | 'event' | 'memo' | 'copy';

export function ScheduleEditor({ date, item, copyFrom, close }: { date: string; item?: CalItem; copyFrom?: Practice; close: () => void }) {
  const app = useApp();
  const { data, backend } = app;
  const practicesOfDay = data.schedules.filter((s): s is Practice => s.kind === 'practice' && s.date === date);
  const [kind, setKind] = useState<Kind>(copyFrom ? 'copy' : item ? item.kind : 'practice');
  // 同じ曜日で一番近い過去の練習を初期値にする
  const wd = new Date(date + 'T00:00:00Z').getUTCDay();
  const practices = data.schedules.filter((s): s is Practice => s.kind === 'practice');
  const sameDay = practices.filter((s) => new Date(s.date + 'T00:00:00Z').getUTCDay() === wd);
  const pool = sameDay.length ? sameDay : practices;
  const last = pool.filter((s) => s.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? pool[0];

  const [p, setP] = useState<Practice>(() =>
    item?.kind === 'practice'
      ? item
      : { id: uid('p'), kind: 'practice', date, title: last?.title ?? '練習', start: last?.start ?? '18:30', end: last?.end ?? '21:30', place: last?.place ?? '', memo: '' },
  );
  const [ev, setEv] = useState<EventItem>(() =>
    item?.kind === 'event' ? item : { id: uid('e'), kind: 'event', date, title: '', time: '', place: '', description: '' },
  );
  const [memo, setMemo] = useState<MemoItem>(() => (item?.kind === 'memo' ? item : { id: uid('m'), kind: 'memo', date, body: '' }));
  const [error, setError] = useState('');

  // 複数日コピー
  const [source, setSource] = useState<string>(copyFrom?.id ?? practicesOfDay[0]?.id ?? '');
  const [targets, setTargets] = useState<Set<string>>(new Set());
  const [copyMonth, setCopyMonth] = useState(date.slice(0, 7));
  const allPractices = useMemo(
    () => data.schedules.filter((s): s is Practice => s.kind === 'practice').sort((a, b) => (a.date < b.date ? 1 : -1)),
    [data.schedules],
  );
  const itemsByDate = useMemo(() => {
    const m = new Map<string, CalItem[]>();
    for (const s of data.schedules) m.set(s.date, [...(m.get(s.date) ?? []), s]);
    return m;
  }, [data.schedules]);

  const save = async () => {
    setError('');
    if (kind === 'practice') {
      if (!p.title.trim()) return setError('タイトルを入力してください');
      if (!p.start || !p.end || p.start >= p.end) return setError('終了時刻は開始時刻より後にしてください');
      const isEdit = item?.kind === 'practice';
      const changed = isEdit && JSON.stringify(item) !== JSON.stringify(p);
      if (isEdit && !changed) return close();
      const ok = await app.run(
        () =>
          backend.updateShared({
            schedules: (list) => (isEdit ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p]),
            news: (n) => pruneNews([scheduleNews(isEdit ? 'changed' : 'added', isEdit && item ? [item.date, p.date] : [p.date], app.me.name), ...n]),
          }),
        isEdit ? `${joinDates([p.date])}の予定を変更しました` : `${joinDates([p.date])}の予定を追加しました`,
      );
      if (ok) close();
    } else if (kind === 'event') {
      if (!ev.title.trim()) return setError('タイトルを入力してください');
      const ok = await app.run(
        () => backend.updateShared({ schedules: (list) => (item ? list.map((x) => (x.id === ev.id ? ev : x)) : [...list, ev]) }),
        '保存しました',
      );
      if (ok) close();
    } else if (kind === 'memo') {
      if (!memo.body.trim()) return setError('本文を入力してください');
      const ok = await app.run(
        () => backend.updateShared({ schedules: (list) => (item ? list.map((x) => (x.id === memo.id ? memo : x)) : [...list, memo]) }),
        '保存しました',
      );
      if (ok) close();
    } else {
      const src = allPractices.find((x) => x.id === source);
      if (!src) return setError('コピー元の練習を選んでください');
      const dates = [...targets].filter((d) => d !== src.date).sort();
      if (!dates.length) return setError('コピー先の日付を選んでください');
      const created: Practice[] = dates.map((d) => ({ ...src, id: uid('p'), date: d }));
      const ok = await app.run(
        () =>
          backend.updateShared({
            schedules: (list) => [...list, ...created],
            news: (n) => pruneNews([scheduleNews('added', dates, app.me.name), ...n]),
          }),
        `${joinDates(dates)}に練習をコピーしました`,
      );
      if (ok) close();
    }
  };

  const tabs: [Kind, string][] = item
    ? [[item.kind, item.kind === 'practice' ? '練習' : item.kind === 'event' ? 'イベント' : 'メモ']]
    : [['practice', '練習'], ['event', 'イベント'], ['memo', 'メモ'], ['copy', '複数日コピー']];

  return (
    <Modal title={`${mdw(date)} ${item ? 'を編集' : 'に登録'}`} onClose={close} wide={kind === 'copy'}>
      <div className="seg" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>

      {kind === 'practice' && (
        <div className="form">
          <label>タイトル<input value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} maxLength={40} /></label>
          <div className="form-row">
            <label>開始時刻<input type="time" value={p.start} onChange={(e) => setP({ ...p, start: e.target.value })} /></label>
            <label>終了時刻<input type="time" value={p.end} onChange={(e) => setP({ ...p, end: e.target.value })} /></label>
          </div>
          <label>場所<input value={p.place} onChange={(e) => setP({ ...p, place: e.target.value })} maxLength={60} /></label>
          <label>メモ<textarea value={p.memo} onChange={(e) => setP({ ...p, memo: e.target.value })} rows={2} maxLength={300} /></label>
          <label>日付<input type="date" value={p.date} onChange={(e) => e.target.value && setP({ ...p, date: e.target.value })} /></label>
        </div>
      )}
      {kind === 'event' && (
        <div className="form">
          <label>タイトル<input value={ev.title} onChange={(e) => setEv({ ...ev, title: e.target.value })} maxLength={40} /></label>
          <div className="form-row">
            <label>日付<input type="date" value={ev.date} onChange={(e) => e.target.value && setEv({ ...ev, date: e.target.value })} /></label>
            <label>時刻<input type="time" value={ev.time} onChange={(e) => setEv({ ...ev, time: e.target.value })} /></label>
          </div>
          <label>場所<input value={ev.place} onChange={(e) => setEv({ ...ev, place: e.target.value })} maxLength={60} /></label>
          <label>説明<textarea value={ev.description} onChange={(e) => setEv({ ...ev, description: e.target.value })} rows={3} maxLength={500} /></label>
        </div>
      )}
      {kind === 'memo' && (
        <div className="form">
          <label>日付<input type="date" value={memo.date} onChange={(e) => e.target.value && setMemo({ ...memo, date: e.target.value })} /></label>
          <label>本文<textarea value={memo.body} onChange={(e) => setMemo({ ...memo, body: e.target.value })} rows={4} maxLength={500} /></label>
        </div>
      )}
      {kind === 'copy' && (
        <div className="form">
          <label>
            コピー元の練習
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">選んでください</option>
              {allPractices.slice(0, 120).map((x) => (
                <option key={x.id} value={x.id}>{mdw(x.date)} {x.start}–{x.end} {x.place}</option>
              ))}
            </select>
          </label>
          <p className="muted small">コピー先の日付をタップして複数選んでください（前後の月にも移動できます）。</p>
          <Calendar
            compact
            month={copyMonth}
            onMonthChange={setCopyMonth}
            selected=""
            onSelect={(d) => setTargets((t) => {
              const n = new Set(t);
              if (n.has(d)) n.delete(d);
              else n.add(d);
              return n;
            })}
            itemsByDate={itemsByDate}
            today={app.today}
            multi={targets}
          />
          <p className="small">選択中: {targets.size ? joinDates([...targets]) : 'なし'}</p>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <div className="row-end">
        <button className="btn" onClick={close}>キャンセル</button>
        <button className="btn primary" onClick={save}>{kind === 'copy' ? `${targets.size}日に作成` : '保存'}</button>
      </div>
    </Modal>
  );
}
