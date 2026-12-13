import { useRef, useState } from 'react';
import type { CourtGender, MatchRow } from '../lib/types';

const G_LABEL: Record<CourtGender, string> = { male: '男子', female: '女子', mixed: '混合' };

interface Props {
  rows: MatchRow[];
  editable: boolean;
  teamCount?: number;
  /** onlyDone=true のとき公開済みにも反映する（完了チェック・性別） */
  onChange?: (rows: MatchRow[], onlyDone: boolean) => void;
  onRemoveRow?: (i: number) => void;
}

export function MatchTable({ rows, editable, teamCount = 99, onChange, onRemoveRow }: Props) {
  const [menu, setMenu] = useState<{ row: number; court: number; x: number; y: number } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const press = useRef<{ timer: number; fired: boolean } | null>(null);

  const update = (fn: (r: MatchRow[]) => void, publishToo: boolean) => {
    const next = structuredClone(rows);
    fn(next);
    onChange?.(next, publishToo);
  };

  const setGender = (row: number, court: number, g: CourtGender) => update((r) => { r[row].courts[court].gender = g; }, true);

  const startPress = (e: React.PointerEvent, row: number, court: number) => {
    if (!editable) return;
    const { clientX, clientY } = e;
    const timer = window.setTimeout(() => {
      if (press.current) press.current.fired = true;
      setMenu({ row, court, x: clientX, y: clientY });
      navigator.vibrate?.(15);
    }, 500);
    press.current = { timer, fired: false };
  };
  const endPress = () => {
    if (press.current) clearTimeout(press.current.timer);
  };

  const numInput = (row: number, court: number, side: 'a' | 'b') => {
    const c = rows[row].courts[court];
    const key = `${row}-${court}-${side}`;
    const value = drafts[key] ?? String(c[side]);
    if (!editable) return <span className={`team-num g-${c.gender}`}>{c[side]}</span>;
    const n = Number(value);
    const valid = /^\d{1,2}$/.test(value) && n >= 1 && n <= teamCount;
    return (
      <input
        className={`team-num g-${c.gender}`}
        inputMode="numeric"
        maxLength={2}
        value={value}
        aria-label={`${row + 1}試合目 コート${court + 1} ${side === 'a' ? '左' : '右'}のチーム番号`}
        aria-invalid={!valid}
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9]/g, '');
          setDrafts((d) => ({ ...d, [key]: v }));
          const num = Number(v);
          if (/^\d{1,2}$/.test(v) && num >= 1 && num <= teamCount) {
            update((r) => { r[row].courts[court][side] = num; }, false);
            setDrafts((d) => {
              const { [key]: _, ...rest } = d;
              void _;
              return rest;
            });
          }
        }}
        onBlur={() => setDrafts((d) => {
          const { [key]: _, ...rest } = d;
          void _;
          return rest;
        })}
        onPointerDown={(e) => startPress(e, row, court)}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={endPress}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ row, court, x: e.clientX, y: e.clientY });
        }}
      />
    );
  };

  return (
    <section className="card match-card">
      <table className="match-table">
        <thead>
          <tr>
            <th className="col-game">試合</th>
            <th>対戦</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.done ? 'done' : ''}>
              <td className="col-game">
                <div className="game-label">{i + 1}試合目</div>
                <label className="done-check">
                  <input type="checkbox" checked={r.done} disabled={!editable}
                    onChange={(e) => update((x) => { x[i].done = e.target.checked; }, true)}
                    aria-label={`${i + 1}試合目 完了`} />
                  <span>完了</span>
                </label>
                {editable && onRemoveRow && <button className="row-del" onClick={() => onRemoveRow(i)} aria-label={`${i + 1}試合目を削除`}>削除</button>}
              </td>
              <td>
                <div className="courts">
                  {r.courts.map((c, k) => (
                    <div key={k} className={`court g-${c.gender}`}>
                      <div className="court-top">
                        {editable ? (
                          <select className={`g-select g-${c.gender}`} value={c.gender} onChange={(e) => setGender(i, k, e.target.value as CourtGender)} aria-label={`${i + 1}試合目 コート${k + 1} の男子/女子/混合`}>
                            <option value="male">男子</option>
                            <option value="female">女子</option>
                            <option value="mixed">混合</option>
                          </select>
                        ) : (
                          <span className={`g-tag g-${c.gender}`}>{G_LABEL[c.gender]}</span>
                        )}
                      </div>
                      <div className="court-pair">
                        {numInput(i, k, 'a')}
                        <span className="vs">vs</span>
                        {numInput(i, k, 'b')}
                      </div>
                      {editable && r.courts.length > 1 && (
                        <button className="court-x" aria-label="このコートを外す" onClick={() => update((x) => { x[i].courts.splice(k, 1); }, false)}>×</button>
                      )}
                    </div>
                  ))}
                  {editable && r.courts.length < 2 && (
                    <button className="court-add" onClick={() => update((x) => { x[i].courts.push({ a: 1, b: 2, gender: 'mixed' }); }, false)} aria-label="コートを追加">＋</button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small legend-line">
        <span className="g-tag g-male">男子</span> <span className="g-tag g-female">女子</span> <span className="g-tag g-mixed">混合</span>
        {editable && ' 番号を長押しでも切り替えられます'}
      </p>
      {menu && (
        <div className="ctx-backdrop" onClick={() => setMenu(null)}>
          <div className="ctx-menu" style={{ left: Math.min(menu.x, window.innerWidth - 150), top: Math.min(menu.y, window.innerHeight - 160) }} onClick={(e) => e.stopPropagation()} role="menu">
            {(['male', 'female', 'mixed'] as CourtGender[]).map((g) => (
              <button key={g} role="menuitem" className={`g-${g}`} onClick={() => { setGender(menu.row, menu.court, g); setMenu(null); }}>{G_LABEL[g]}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
