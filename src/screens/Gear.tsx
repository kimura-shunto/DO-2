import { useState } from 'react';
import { useApp } from '../state';
import { Modal, useDialogs } from '../ui/dialogs';
import { formatDateTime } from '../lib/date';
import { uid } from '../lib/crypto';
import type { GearItem, GearStatus } from '../lib/types';

const STORAGE = '部室';

export function GearPage() {
  const app = useApp();
  const { data, isAdmin, backend } = app;
  const { confirm } = useDialogs();
  const [edit, setEdit] = useState<GearItem | null>(null);
  const [logOf, setLogOf] = useState<GearItem | null>(null);

  const setStatus = (item: GearItem, holder: string, status: string, text: string) =>
    app.run(
      () =>
        backend.updateShared({
          gearStatus: (all) => {
            const prev: GearStatus = all[item.id] ?? { holder: STORAGE, status: '保管中', updatedAt: 0, log: [] };
            return { ...all, [item.id]: { holder, status, updatedAt: Date.now(), log: [{ at: Date.now(), text }, ...prev.log].slice(0, 20) } };
          },
        }),
      '更新しました',
    );

  const remove = async (item: GearItem) => {
    if (!(await confirm(`本当にこの備品を削除しますか？\n（${item.name} ${item.label}）`))) return;
    await app.run(
      () =>
        backend.updateShared({
          gear: (g) => g.filter((x) => x.id !== item.id),
        }),
      '削除しました',
    );
  };

  return (
    <div className="stack">
      {isAdmin && <button className="btn primary block" onClick={() => setEdit({ id: uid('g'), name: '', label: '' })}>＋ 備品を追加</button>}
      <ul className="gear-list">
        {data.gear.map((g) => {
          const st = data.gearStatus[g.id] ?? { holder: STORAGE, status: '保管中', updatedAt: 0, log: [] };
          const mine = st.holder === app.me.name;
          return (
            <li key={g.id} className="card gear">
              <div className="gear-main">
                <div className="strong">{g.name} <span className="muted">{g.label}</span></div>
                <div className="small">
                  持ち主: <b>{st.holder}</b> ・ <span className={`status ${st.holder === STORAGE ? 'ok' : 'out'}`}>{st.status}</span>
                </div>
                <div className="muted small">最終更新: {st.updatedAt ? formatDateTime(st.updatedAt) : '—'}</div>
              </div>
              <div className="gear-actions">
                {!mine && <button className="btn small primary" onClick={() => setStatus(g, app.me.name, '持ち出し中', `${app.me.name} が持ち帰り`)}>私が持ち帰りました</button>}
                {st.holder !== STORAGE && <button className="btn small" onClick={() => setStatus(g, STORAGE, '保管中', `${app.me.name} が${STORAGE}に返却`)}>返却しました</button>}
                <button className="btn small" onClick={() => setLogOf(g)}>履歴</button>
                {isAdmin && <button className="btn small" onClick={() => setEdit(g)}>編集</button>}
                {isAdmin && <button className="btn small danger-outline" onClick={() => remove(g)}>削除</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {edit && <GearEditor item={edit} close={() => setEdit(null)} />}
      {logOf && (
        <Modal title={`${logOf.name} ${logOf.label} の更新履歴`} onClose={() => setLogOf(null)}>
          <ul className="log">
            {(data.gearStatus[logOf.id]?.log ?? []).map((l, i) => <li key={i}><span className="muted small">{formatDateTime(l.at)}</span> {l.text}</li>)}
            {!data.gearStatus[logOf.id]?.log.length && <li className="muted">履歴はありません</li>}
          </ul>
        </Modal>
      )}
    </div>
  );
}

function GearEditor({ item, close }: { item: GearItem; close: () => void }) {
  const app = useApp();
  const exists = app.data.gear.some((g) => g.id === item.id);
  const st = app.data.gearStatus[item.id];
  const [v, setV] = useState(item);
  const [holder, setHolder] = useState(st?.holder ?? STORAGE);
  const [status, setStatus] = useState(st?.status ?? '保管中');
  const [err, setErr] = useState('');
  const save = async () => {
    if (!v.name.trim()) return setErr('備品名を入力してください');
    const changedStatus = !st || st.holder !== holder || st.status !== status;
    const ok = await app.run(() =>
      app.backend.updateShared({
        gear: (g) => (exists ? g.map((x) => (x.id === v.id ? v : x)) : [...g, v]),
        ...(changedStatus
          ? {
              gearStatus: (all) => ({
                ...all,
                [v.id]: { holder, status, updatedAt: Date.now(), log: [{ at: Date.now(), text: `${app.me.name} が「${holder}・${status}」に変更` }, ...(all[v.id]?.log ?? [])].slice(0, 20) },
              }),
            }
          : {}),
      }),
    '保存しました');
    if (ok) close();
  };
  return (
    <Modal title={exists ? '備品を編集' : '備品を追加'} onClose={close}>
      <div className="form">
        <label>備品名<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={30} /></label>
        <label>個数または識別名<input value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} maxLength={20} placeholder="例: A、10 枚" /></label>
        <label>現在の持ち主<input value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={30} /></label>
        <label>状態<input value={status} onChange={(e) => setStatus(e.target.value)} maxLength={20} placeholder="例: 保管中、修理中" /></label>
      </div>
      {err && <p className="error">{err}</p>}
      <div className="row-end">
        <button className="btn" onClick={close}>キャンセル</button>
        <button className="btn primary" onClick={save}>保存</button>
      </div>
    </Modal>
  );
}
