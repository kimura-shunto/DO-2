import { useState } from 'react';
import { useApp } from '../state';
import { useDialogs } from '../ui/dialogs';
import { ProfileFields, validateProfile } from '../components/ProfileForm';
import { DUPLICATE_NAME_MESSAGE } from '../lib/normalize';
import { deleteAccount, logout } from '../lib/cloud';
import type { Profile } from '../lib/backend';

export function AccountPage({ onLeft }: { onLeft: () => void }) {
  const app = useApp();
  const { confirm, toast } = useDialogs();
  const [p, setP] = useState<Profile>({ name: app.me.name, gender: app.me.gender, year: app.me.year, position: app.me.position });
  const [err, setErr] = useState('');

  const save = async () => {
    setErr('');
    const v = validateProfile(p);
    if (v) return setErr(v);
    try {
      await app.backend.updateProfile({ ...p, name: p.name.trim() });
      toast('プロフィールを保存しました');
    } catch (e) {
      const m = (e as Error).message;
      setErr(m === 'DUPLICATE_NAME' || (e as Error).name === 'DuplicateNameError' ? DUPLICATE_NAME_MESSAGE : m);
    }
  };

  const remove = async () => {
    if (!(await confirm('アカウントを本当に退会（削除）しますか？\n参加中のすべてのコミュニティから離脱し、元に戻せません。', { okLabel: '退会する' }))) return;
    const ok = await app.run(() => deleteAccount(app.account!.uid), '退会しました');
    if (ok) onLeft();
  };

  return (
    <div className="stack">
      <section className="card form">
        <h2 className="h3">プロフィール（{app.data.name}）</h2>
        <ProfileFields value={p} onChange={setP} />
        {err && <p className="error">{err}</p>}
        <button className="btn primary" onClick={save}>保存</button>
      </section>
      {app.account ? (
        <section className="card stack">
          <p className="small">メールアドレス: {app.account.email}<br /><span className="muted">（本人にだけ表示されます）</span></p>
          <button className="btn" onClick={async () => { await logout(); onLeft(); }}>ログアウト</button>
          <button className="btn danger-outline" onClick={remove}>アカウントを退会</button>
        </section>
      ) : (
        <section className="card">
          <p className="muted small">デモモードではログインしていません。</p>
        </section>
      )}
    </div>
  );
}
