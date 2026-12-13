import { useState } from 'react';
import type { User } from 'firebase/auth';
import { firebaseConfigured, jaError } from '../lib/firebase';
import { logout, resetPin, signIn, signUp, type DirectoryEntry } from '../lib/cloud';
import { JoinOrCreate } from '../components/JoinOrCreate';

export function Welcome({ user, communities, onEnter }: { user: User | null; communities: DirectoryEntry[]; onEnter: (id: string) => void }) {
  return (
    <div className="welcome">
      <div className="welcome-hero">
        <img src="/basudo-icon.png" alt="" width={88} height={88} />
        <h1>DO!</h1>
        <p>バスケットボールサークルの運営アプリ</p>
      </div>
      <div className="card welcome-card">
        {!firebaseConfigured ? (
          <p className="muted">クラウド（Firebase）が未設定のため、デモモードだけ利用できます。</p>
        ) : user ? (
          <SignedIn user={user} communities={communities} onEnter={onEnter} />
        ) : (
          <AuthForm />
        )}
        <hr />
        <button className="btn block" onClick={() => onEnter('demo')}>デモを見る（データは保存されません）</button>
      </div>
    </div>
  );
}

function AuthForm() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (pin.length < 6) return setErr('PIN またはパスワードは 6 文字以上にしてください');
    setBusy(true);
    try {
      if (mode === 'login') await signIn(email.trim(), pin);
      else await signUp(email.trim(), pin);
    } catch (e2) {
      setErr(jaError(e2));
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    setErr('');
    if (!email.trim()) return setErr('メールアドレスを入力してから押してください');
    try {
      await resetPin(email.trim());
      setMsg('PIN 再設定用のメールを送信しました');
    } catch (e) {
      setErr(jaError(e));
    }
  };
  return (
    <form className="form" onSubmit={submit}>
      <div className="seg">
        <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>ログイン</button>
        <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>新規登録</button>
      </div>
      <label>
        メールアドレス
        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <span className="muted small">ログインと PIN 再設定にだけ使います。他のメンバーには表示されません。</span>
      </label>
      <label>
        PIN またはパスワード（6 文字以上）
        <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pin} onChange={(e) => setPin(e.target.value)} required minLength={6} />
      </label>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok-box">{msg}</p>}
      <button className="btn primary block" disabled={busy}>{busy ? '処理中…' : mode === 'login' ? 'ログイン' : '登録して次へ'}</button>
      {mode === 'register' && <p className="muted small">次の画面で、表示名・性別・学年・ポジションを登録してコミュニティに参加します。</p>}
      {mode === 'login' && <button type="button" className="link" onClick={reset}>PIN を忘れた場合</button>}
    </form>
  );
}

function SignedIn({ user, communities, onEnter }: { user: User; communities: DirectoryEntry[]; onEnter: (id: string) => void }) {
  return (
    <div className="stack">
      <p className="small muted">ログイン中: {user.email}</p>
      {communities.length > 0 && (
        <div>
          <h2 className="h3">参加中のコミュニティ</h2>
          <ul className="community-list">
            {communities.map((c) => (
              <li key={c.id}>
                <button className="btn block" onClick={() => onEnter(c.id)}>{c.name} <span className="muted small">ID {c.id}</span></button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h2 className="h3">コミュニティに参加・作成</h2>
      <JoinOrCreate uid={user.uid} onDone={onEnter} />
      <button className="link" onClick={() => logout()}>ログアウト</button>
    </div>
  );
}
