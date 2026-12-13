import { useState } from 'react';
import { useApp } from '../state';
import { Modal, useDialogs } from '../ui/dialogs';
import { JoinOrCreate } from '../components/JoinOrCreate';
import { DEMO_ID } from '../lib/demo';

export function CommunitySwitcher({ close }: { close: () => void }) {
  const app = useApp();
  const go = (id: string) => {
    close();
    if (id !== (app.backend.mode === 'demo' ? 'demo' : app.data.id)) app.switchCommunity(id);
  };
  return (
    <Modal title="コミュニティを切り替える" onClose={close}>
      <ul className="community-list">
        {app.communities.map((c) => (
          <li key={c.id}>
            <button className={`btn block ${app.backend.mode === 'cloud' && app.data.id === c.id ? 'current' : ''}`} onClick={() => go(c.id)}>
              {c.name} <span className="muted small">ID {c.id}</span>
            </button>
          </li>
        ))}
        <li>
          <button className={`btn block ${app.backend.mode === 'demo' ? 'current' : ''}`} onClick={() => go('demo')}>
            デモ <span className="muted small">ID {DEMO_ID}・デモモード</span>
          </button>
        </li>
      </ul>
      <div className="row-end">
        <button className="btn primary" onClick={() => { close(); app.openPage('community'); }}>ID で参加・新規作成</button>
      </div>
    </Modal>
  );
}

export function CommunityPage({ onLeft }: { onLeft: () => void }) {
  const app = useApp();
  const { confirm } = useDialogs();
  const [name, setName] = useState(app.data.name);
  const isDemo = app.backend.mode === 'demo';

  const rename = async () => {
    if (!name.trim() || name.trim() === app.data.name) return;
    await app.run(() => app.backend.renameCommunity(name.trim()), 'コミュニティ名を変更しました（ID は変わりません）');
  };
  const leave = async () => {
    if (!(await confirm(`コミュニティ「${app.data.name}」から本当に離脱しますか？\nアカウントは削除されません。`, { okLabel: '離脱する' }))) return;
    const ok = await app.run(() => app.backend.leaveCommunity(), '離脱しました');
    if (ok) onLeft();
  };

  return (
    <div className="stack">
      <section className="card">
        <h2 className="h3">現在のコミュニティ</h2>
        <dl className="kv">
          <dt>名前</dt>
          <dd>{app.data.name}</dd>
          <dt>コミュニティ ID</dt>
          <dd className="mono big">{app.data.id}{isDemo && <span className="muted small">（デモ）</span>}</dd>
          <dt>メンバー</dt>
          <dd>{app.data.members.length} 人（管理者 {app.data.adminUids.length} 人）</dd>
        </dl>
        <button className="btn small" onClick={() => navigator.clipboard?.writeText(app.data.id)}>ID をコピー</button>
        {app.isAdmin && (
          <div className="form">
            <label>
              コミュニティ名（管理者のみ変更可・ID は変わりません）
              <div className="form-row">
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
                <button className="btn primary" onClick={rename} disabled={!name.trim() || name.trim() === app.data.name}>変更</button>
              </div>
            </label>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="h3">切り替え</h2>
        <ul className="community-list">
          {app.communities.map((c) => (
            <li key={c.id}>
              <button className="btn block" disabled={!isDemo && app.data.id === c.id} onClick={() => app.switchCommunity(c.id)}>{c.name} <span className="muted small">ID {c.id}</span></button>
            </li>
          ))}
          {!isDemo && <li><button className="btn block" onClick={() => app.switchCommunity('demo')}>デモ <span className="muted small">デモモード</span></button></li>}
        </ul>
      </section>

      <section className="card">
        <h2 className="h3">ID で参加・新しく作る</h2>
        {app.account ? (
          <JoinOrCreate uid={app.account.uid} initialProfile={isDemo ? undefined : { name: app.me.name, gender: app.me.gender, year: app.me.year, position: app.me.position }} onDone={(id) => app.switchCommunity(id)} />
        ) : app.firebaseReady ? (
          <>
            <p className="muted">クラウドのコミュニティに参加するには、ログインまたは新規登録が必要です。</p>
            <button className="btn primary" onClick={onLeft}>ログイン・新規登録へ</button>
          </>
        ) : (
          <p className="muted">クラウド（Firebase）が未設定のため、デモだけ利用できます。</p>
        )}
      </section>

      {!isDemo && (
        <section className="card">
          <h2 className="h3">コミュニティから離脱</h2>
          <p className="muted small">離脱してもアカウントは削除されません。管理者は先に管理者をやめる必要があります。</p>
          <button className="btn danger-outline" onClick={leave}>このコミュニティから離脱</button>
        </section>
      )}
    </div>
  );
}
