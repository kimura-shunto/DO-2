import { useState } from 'react';
import { useApp } from '../state';
import { useDialogs } from '../ui/dialogs';
import { DEMO_ADMIN_PASSWORD } from '../lib/demo';

export function AdminPage() {
  const app = useApp();
  const { confirm } = useDialogs();
  const [pw, setPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [err, setErr] = useState('');
  const admins = app.data.adminUids.map((u) => app.data.members.find((m) => m.uid === u)?.name ?? '（退会済み）');
  const multi = app.data.adminUids.length >= 2;

  if (!app.isAdmin) {
    return (
      <div className="stack">
        <section className="card form">
          <h2 className="h3">管理者になる</h2>
          <p className="muted small">コミュニティの管理者パスワードを入力してください。</p>
          {app.backend.mode === 'demo' && <p className="ok-box small">デモの管理者パスワード: <b className="mono">{DEMO_ADMIN_PASSWORD}</b>（本番のクラウドとは別です）</p>}
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="管理者パスワード" aria-label="管理者パスワード" autoComplete="off" />
          <button className="btn primary" disabled={!pw} onClick={async () => {
            const ok = await app.run(() => app.backend.becomeAdmin(pw), '管理者になりました');
            if (ok) setPw('');
          }}>管理者になる</button>
        </section>
        <section className="card">
          <p className="small">現在の管理者: {admins.join('、') || 'なし'}</p>
        </section>
      </div>
    );
  }

  const resign = async () => {
    if (!multi) return;
    if (!(await confirm('本当に管理者をやめますか？\nもう一度なるには管理者パスワードが必要です。', { okLabel: '管理者をやめる' }))) return;
    await app.run(() => app.backend.resignAdmin(), '管理者をやめました');
  };
  const changePw = async () => {
    setErr('');
    if (newPw.length < 8) return setErr('パスワードは 8 文字以上にしてください');
    if (newPw !== newPw2) return setErr('確認用のパスワードが一致しません');
    if (!(await confirm('管理者パスワードを変更しますか？', { okLabel: '変更する', danger: false }))) return;
    const ok = await app.run(() => app.backend.changeAdminPassword(newPw), app.backend.mode === 'demo' ? 'デモではパスワードは変更されません' : 'パスワードを変更しました');
    if (ok) {
      setNewPw('');
      setNewPw2('');
    }
  };

  return (
    <div className="stack">
      <section className="card">
        <h2 className="h3">管理者（{admins.length} 人）</h2>
        <ul className="plain">{admins.map((n, i) => <li key={i}>{n}{app.data.adminUids[i] === app.backend.myUid ? '（あなた）' : ''}</li>)}</ul>
        <p className="muted small">他の人を管理者にするには、その人にメニューの「管理者になる」から管理者パスワードを入力してもらいます。</p>
      </section>
      <section className="card form">
        <h2 className="h3">管理者パスワードの変更</h2>
        {multi ? (
          <>
            <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="新しいパスワード（8 文字以上）" aria-label="新しいパスワード" autoComplete="new-password" />
            <input type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} placeholder="確認のためもう一度" aria-label="新しいパスワード（確認）" autoComplete="new-password" />
            {err && <p className="error">{err}</p>}
            <button className="btn primary" onClick={changePw}>変更する</button>
          </>
        ) : (
          <p className="muted small">管理者が 2 人以上いるときだけ変更できます（紛失時の救済のため）。</p>
        )}
      </section>
      <section className="card">
        <h2 className="h3">管理者をやめる</h2>
        {multi ? (
          <button className="btn danger-outline" onClick={resign}>管理者をやめる</button>
        ) : (
          <p className="muted small">管理者があなた 1 人だけのため、やめられません。先に他の人を管理者にしてください。</p>
        )}
      </section>
    </div>
  );
}
