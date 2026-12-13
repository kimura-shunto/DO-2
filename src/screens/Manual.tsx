import { useState } from 'react';
import { useApp } from '../state';
import { Modal, useDialogs } from '../ui/dialogs';
import { uid } from '../lib/crypto';

export function ManualPage() {
  const app = useApp();
  const { confirm } = useDialogs();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const items = app.data.manual;
  const remove = async (id: string, title: string) => {
    if (!(await confirm(`マニュアル項目「${title}」を本当に削除しますか？`))) return;
    await app.run(() => app.backend.updateShared({ manual: (m) => m.filter((x) => x.id !== id) }), '削除しました');
  };
  return (
    <div className="stack">
      {app.isAdmin && <button className="btn primary block" onClick={() => setAdding(true)}>＋ 項目を追加</button>}
      <ol className="manual">
        {items.map((m, i) => (
          <li key={m.id} className="card">
            <button className="manual-q" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
              <span className="manual-no">{i + 1}</span>
              <span>{m.title}</span>
              <span className="caret">{open === m.id ? '▴' : '▾'}</span>
            </button>
            {open === m.id && (
              <div className="manual-a">
                <p className="pre">{m.body}</p>
                {app.isAdmin && <button className="btn small danger-outline" onClick={() => remove(m.id, m.title)}>この項目を削除</button>}
              </div>
            )}
          </li>
        ))}
      </ol>
      {!items.length && <p className="muted">項目はありません。</p>}
      {adding && <ManualEditor close={() => setAdding(false)} />}
    </div>
  );
}

function ManualEditor({ close }: { close: () => void }) {
  const app = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const save = async () => {
    if (!title.trim() || !body.trim()) return setErr('見出しと説明を入力してください');
    const ok = await app.run(() => app.backend.updateShared({ manual: (m) => [...m, { id: uid('m'), title: title.trim(), body: body.trim() }] }), '追加しました');
    if (ok) close();
  };
  return (
    <Modal title="マニュアル項目を追加" onClose={close}>
      <div className="form">
        <label>見出し<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={40} /></label>
        <label>説明<textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={2000} /></label>
      </div>
      {err && <p className="error">{err}</p>}
      <div className="row-end">
        <button className="btn" onClick={close}>キャンセル</button>
        <button className="btn primary" onClick={save}>追加</button>
      </div>
    </Modal>
  );
}
