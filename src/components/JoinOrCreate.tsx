import { useState } from 'react';
import { ProfileFields, emptyProfile, validateProfile } from './ProfileForm';
import { InitialPassword } from './InitialPassword';
import { createCommunity, DuplicateNameError, joinCommunity, lookupCommunity, type DirectoryEntry } from '../lib/cloud';
import { DUPLICATE_NAME_MESSAGE } from '../lib/normalize';
import { jaError } from '../lib/firebase';
import type { Profile } from '../lib/backend';

export function JoinOrCreate({ uid, initialProfile, onDone }: { uid: string; initialProfile?: Profile; onDone: (id: string) => void }) {
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [cid, setCid] = useState('');
  const [found, setFound] = useState<DirectoryEntry | null | 'none'>(null);
  const [name, setName] = useState('');
  const [profile, setProfile] = useState<Profile>(initialProfile ?? emptyProfile());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; password: string } | null>(null);

  const search = async () => {
    setErr('');
    setFound(null);
    const id = cid.replace(/[^0-9]/g, '');
    if (!/^\d{8}$/.test(id)) return setErr('コミュニティ ID は 8 桁の数字です');
    try {
      setFound((await lookupCommunity(id)) ?? 'none');
    } catch (e) {
      setErr(jaError(e));
    }
  };

  const submit = async () => {
    setErr('');
    const pErr = validateProfile(profile);
    if (pErr) return setErr(pErr);
    setBusy(true);
    try {
      if (mode === 'join') {
        if (!found || found === 'none') return setErr('先に ID を検索してください');
        await joinCommunity(found.id, uid, profile);
        onDone(found.id);
      } else {
        if (!name.trim()) return setErr('コミュニティ名を入力してください');
        setCreated(await createCommunity(name, uid, profile));
      }
    } catch (e) {
      setErr(e instanceof DuplicateNameError ? DUPLICATE_NAME_MESSAGE : jaError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form">
      <div className="seg">
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>ID で参加</button>
        <button className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>新しく作る</button>
      </div>
      {mode === 'join' ? (
        <>
          <label>
            コミュニティ ID（8 桁）
            <div className="form-row">
              <input inputMode="numeric" maxLength={8} value={cid} onChange={(e) => { setCid(e.target.value.replace(/[^0-9]/g, '')); setFound(null); }} placeholder="例: 10000002" />
              <button className="btn" onClick={search} type="button">検索</button>
            </div>
          </label>
          {found === 'none' && <p className="error">この ID のコミュニティは見つかりません。</p>}
          {found && found !== 'none' && <p className="ok-box">「{found.name}」（メンバー {found.memberCount} 人）が見つかりました。</p>}
        </>
      ) : (
        <label>
          コミュニティ名
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="例: 同好会" />
          <span className="muted small">ID（8 桁）は自動で発行され、後から変更できません。名前は管理者が変更できます。</span>
        </label>
      )}
      <fieldset className="fieldset">
        <legend>このコミュニティでのプロフィール</legend>
        <ProfileFields value={profile} onChange={setProfile} />
      </fieldset>
      {err && <p className="error">{err}</p>}
      <button className="btn primary block" disabled={busy || (mode === 'join' && (!found || found === 'none'))} onClick={submit}>
        {busy ? '処理中…' : mode === 'join' ? '参加する' : '作成する'}
      </button>
      {created && <InitialPassword id={created.id} name={name} password={created.password} close={() => onDone(created.id)} />}
    </div>
  );
}
