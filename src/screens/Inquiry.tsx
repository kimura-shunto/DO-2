import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../state';
import { useDialogs } from '../ui/dialogs';
import { formatDateTime } from '../lib/date';
import type { Inquiry } from '../lib/types';

export function InquiryPage() {
  const app = useApp();
  const { confirm } = useDialogs();
  const [body, setBody] = useState('');
  const [list, setList] = useState<Inquiry[] | null>(null);

  const load = useCallback(async () => {
    if (!app.isAdmin) return;
    await app.run(async () => setList(await app.backend.listInquiries()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.isAdmin, app.backend]);
  useEffect(() => {
    load();
  }, [load]);

  const send = async () => {
    if (!body.trim()) return;
    const ok = await app.run(() => app.backend.sendInquiry(body.trim()), '匿名で送信しました');
    if (ok) {
      setBody('');
      load();
    }
  };
  const remove = async (q: Inquiry) => {
    if (!(await confirm(`この問い合わせを対応済みとして削除しますか？\n「${q.body.slice(0, 40)}${q.body.length > 40 ? '…' : ''}」`, { okLabel: '対応済みとして削除' }))) return;
    const ok = await app.run(() => app.backend.deleteInquiry(q.id), '削除しました');
    if (ok) setList((l) => l?.filter((x) => x.id !== q.id) ?? null);
  };

  return (
    <div className="stack">
      <section className="card form">
        <h2 className="h3">問い合わせ・フィードバック</h2>
        <p className="muted small">送信者の名前は記録されず、匿名で管理者に届きます。</p>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder="運営への要望や質問を書いてください" aria-label="問い合わせ内容" />
        <button className="btn primary" disabled={!body.trim()} onClick={send}>匿名で送信</button>
      </section>
      {app.isAdmin && (
        <section className="card">
          <h2 className="h3">受け取った問い合わせ（管理者のみ）</h2>
          {list === null ? <p className="muted">読み込み中…</p> : !list.length ? <p className="muted">未対応の問い合わせはありません。</p> : (
            <ul className="inquiries">
              {list.map((q) => (
                <li key={q.id}>
                  <p className="pre">{q.body}</p>
                  <div className="row-between">
                    <span className="muted small">{formatDateTime(q.createdAt)}</span>
                    <button className="btn small danger-outline" onClick={() => remove(q)}>対応済みとして削除</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
