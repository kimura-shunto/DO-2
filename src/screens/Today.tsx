import { useMemo, useState } from 'react';
import { useApp, usePeople } from '../state';
import { useDialogs } from '../ui/dialogs';
import { mdw } from '../lib/date';
import { defaultSettings, effectiveTeams, generateMatches, parseCount, splitTeams, type Player } from '../lib/teams';
import { uid } from '../lib/crypto';
import type { CheckStatus, Gender, Practice, PublishedSession, SessionDraft, Team, TeamSettings } from '../lib/types';
import { MatchTable } from '../components/MatchTable';

type TodayTab = 'teams' | 'matches' | 'roster';

export const emptySession = (date: string): PublishedSession => ({
  date,
  roster: { added: [], removed: [] },
  teams: null,
  teamsPublishedAt: 0,
  moves: {},
  matches: null,
  matchesPublishedAt: 0,
});

/** 当日名簿（チェックイン済み + 管理者追加 − 管理者削除） */
export function useRoster(date: string) {
  const { data } = useApp();
  return useMemo(() => {
    const session = data.sessions[date];
    const removed = new Set(session?.roster.removed ?? []);
    const players: Player[] = [];
    const watching: string[] = [];
    const left: string[] = [];
    for (const m of data.members) {
      const st = data.memberStates[m.uid]?.checkins[date]?.status;
      if (removed.has(m.uid)) continue;
      if (st === 'in') players.push({ id: m.uid, gender: m.gender, position: m.position, name: m.name });
      else if (st === 'watch') watching.push(m.uid);
      else if (st === 'out') left.push(m.uid);
    }
    for (const g of session?.roster.added ?? []) if (!removed.has(g.id)) players.push({ id: g.id, gender: g.gender, name: g.name });
    return { players, watching, left, removed: [...removed] };
  }, [data, date]);
}

export function Today() {
  const app = useApp();
  const { data, today, isAdmin, backend } = app;
  const practice = data.schedules.find((s): s is Practice => s.kind === 'practice' && s.date === today);
  const [tab, setTab] = useState<TodayTab>('teams');
  const roster = useRoster(today);
  const my = data.memberStates[backend.myUid]?.checkins[today];
  const next = data.schedules
    .filter((s): s is Practice => s.kind === 'practice' && s.date > today)
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0];

  if (!practice) {
    return (
      <div className="stack">
        <section className="card today-head">
          <h1>今日の練習</h1>
          <p className="today-date">{mdw(today)}</p>
          <div className="empty-day">
            <p className="strong">今日は練習がありません。</p>
            {next ? <p className="muted">次の練習: {mdw(next.date)} {next.start}–{next.end} ・ {next.place}</p> : <p className="muted">予定されている練習はまだありません。</p>}
          </div>
        </section>
      </div>
    );
  }

  const now = app.nowTime();
  const open = now >= practice.start && now <= practice.end;
  const setStatus = (status: CheckStatus) =>
    app.run(
      () => backend.updateMyState((s) => ({ ...s, checkins: { ...s.checkins, [today]: { status, at: Date.now() } } })),
      status === 'in' ? 'チェックインしました' : status === 'out' ? 'チェックアウトしました' : '見学にしました',
    );

  return (
    <div className="stack today">
      <section className="card today-head">
        <div className="today-title">
          <h1>今日の練習</h1>
          <span className="today-date">{mdw(today)}</span>
        </div>
        <p className="muted small">{practice.start}–{practice.end} ・ {practice.place}</p>
        <div className="checkin-bar">
          <span className="checkin-count"><b>{roster.players.length}</b>人 チェックイン</span>
          <span className={`my-status ${my?.status ?? 'none'}`}>
            {my?.status === 'in' ? 'チェックイン済み' : my?.status === 'out' ? 'チェックアウト済み' : my?.status === 'watch' ? '見学' : '未チェックイン'}
          </span>
          <div className="checkin-actions">
            {my?.status !== 'in' && <button className="btn xs primary" disabled={!open} onClick={() => setStatus('in')}>チェックイン</button>}
            {my?.status === 'in' && <button className="btn xs" disabled={!open} onClick={() => setStatus('out')}>チェックアウト</button>}
            {my?.status !== 'watch' && <button className="btn xs" disabled={!open} onClick={() => setStatus('watch')}>見学・途中参加</button>}
          </div>
        </div>
        {!open && <p className="muted small">チェックインは {practice.start}–{practice.end} の間だけできます。</p>}
      </section>

      <div className="seg tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'teams'} className={tab === 'teams' ? 'on' : ''} onClick={() => setTab('teams')}>チーム</button>
        <button role="tab" aria-selected={tab === 'matches'} className={tab === 'matches' ? 'on' : ''} onClick={() => setTab('matches')}>対戦表</button>
        {isAdmin && <button role="tab" aria-selected={tab === 'roster'} className={tab === 'roster' ? 'on' : ''} onClick={() => setTab('roster')}>当日名簿</button>}
      </div>

      {tab === 'teams' && <TeamsTab date={today} players={roster.players} />}
      {tab === 'matches' && <MatchesTab date={today} />}
      {tab === 'roster' && isAdmin && <RosterTab date={today} />}
    </div>
  );
}

function usePicks(date: string) {
  const { data } = useApp();
  return useMemo(() => {
    const picks: Record<string, { team: number; at: number } | undefined> = {};
    for (const [u, st] of Object.entries(data.memberStates)) picks[u] = st.teamPicks?.[date];
    return picks;
  }, [data.memberStates, date]);
}

function TeamsTab({ date, players }: { date: string; players: Player[] }) {
  const app = useApp();
  const { data, isAdmin, backend } = app;
  const people = usePeople();
  const published = data.sessions[date];
  const draft = isAdmin ? data.drafts[date] : undefined;
  const picks = usePicks(date);
  const [settings, setSettings] = useState<TeamSettings>(() => draft?.settings ?? defaultSettings(players));
  const [raw, setRaw] = useState<{ teams: string; courts: string } | null>(null);

  const slot = settings.mode === 'mixed' ? settings.mixed : settings[settings.focus];
  const teamsRaw = raw?.teams ?? String(slot.teams);
  const courtsRaw = raw?.courts ?? String(slot.courts);
  const teamsVal = parseCount(teamsRaw, 1, 30);
  const courtsVal = parseCount(courtsRaw, 1, 10);

  const setSlot = (teams: string, courts: string) => {
    setRaw({ teams, courts });
    const t = parseCount(teams, 1, 30);
    const c = parseCount(courts, 1, 10);
    if (t === null || c === null) return;
    const key = settings.mode === 'mixed' ? 'mixed' : settings.focus;
    setSettings({ ...settings, [key]: { teams: t, courts: c } });
  };
  const switchSettings = (s: TeamSettings) => {
    setRaw(null);
    setSettings(s);
  };

  const baseTeams = isAdmin && draft ? draft.teams : published?.teams ?? null;
  const moves = isAdmin && draft ? draft.moves : published?.moves ?? {};
  const teams = baseTeams ? effectiveTeams(baseTeams, moves, picks) : null;
  const myTeam = teams?.find((t) => t.members.includes(backend.myUid));
  const unpublished = isAdmin && draft && JSON.stringify(draft.teams) !== JSON.stringify(published?.teams ?? null);

  const runSplit = async () => {
    if (teamsVal === null || courtsVal === null) return;
    if (players.length < 2) return app.run(async () => { throw new Error('チェックイン済みの人が 2 人以上必要です'); });
    const { teams: t, fellBack } = splitTeams(players, settings);
    const d: SessionDraft = { date, settings, teams: t, matches: draft?.matches ?? [], moves: {}, updatedAt: Date.now() };
    await app.run(
      () => backend.updateDrafts((all) => ({ ...all, [date]: d })),
      fellBack ? '女子が 2 チーム未満のため、混合でチーム分けしました（未公開）' : 'チーム分けしました（未公開）',
    );
  };

  const moveMember = (memberId: string, to: number) =>
    app.run(() =>
      backend.updateDrafts((all) => {
        const d = all[date];
        if (!d) return all;
        const cur = effectiveTeams(d.teams, d.moves, picks);
        const nextTeams: Team[] = cur.map((t) => ({ ...t, members: t.members.filter((m) => m !== memberId) }));
        nextTeams.find((t) => t.no === to)?.members.push(memberId);
        return { ...all, [date]: { ...d, teams: nextTeams, moves: { ...d.moves, [memberId]: Date.now() }, updatedAt: Date.now() } };
      }),
    );

  const publish = () =>
    app.run(
      () =>
        backend.updateShared({
          sessions: (s) => ({
            ...s,
            [date]: { ...(s[date] ?? emptySession(date)), teams: draft!.teams, moves: draft!.moves, teamsPublishedAt: Date.now() },
          }),
        }),
      'チームを公開しました',
    );

  const pickTeam = (no: number) =>
    app.run(() => backend.updateMyState((s) => ({ ...s, teamPicks: { ...s.teamPicks, [date]: { team: no, at: Date.now() } } })), `チーム ${no} を選びました`);

  return (
    <div className="stack">
      {isAdmin && (
        <section className="card team-settings">
          <div className="ts-row">
            <div className="seg mini">
              <button className={settings.mode === 'mixed' ? 'on' : ''} onClick={() => switchSettings({ ...settings, mode: 'mixed' })}>混合</button>
              <button className={settings.mode === 'separate' ? 'on' : ''} onClick={() => switchSettings({ ...settings, mode: 'separate' })}>別</button>
            </div>
            {settings.mode === 'separate' && (
              <div className="seg mini">
                <button className={`male ${settings.focus === 'male' ? 'on' : ''}`} onClick={() => switchSettings({ ...settings, focus: 'male' })}>男子</button>
                <button className={`female ${settings.focus === 'female' ? 'on' : ''}`} onClick={() => switchSettings({ ...settings, focus: 'female' })}>女子</button>
              </div>
            )}
            <span className="muted small ts-count">
              {players.length}人（男{players.filter((p) => p.gender === 'male').length}・女{players.filter((p) => p.gender === 'female').length}）
            </span>
          </div>
          <div className="ts-row">
            <label className="num-field">
              <span>チーム数</span>
              <input inputMode="numeric" pattern="[0-9]*" maxLength={2} value={teamsRaw} aria-invalid={teamsVal === null}
                onChange={(e) => setSlot(e.target.value.replace(/[^0-9０-９]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)), courtsRaw)} />
            </label>
            <label className="num-field">
              <span>コート数</span>
              <input inputMode="numeric" pattern="[0-9]*" maxLength={2} value={courtsRaw} aria-invalid={courtsVal === null}
                onChange={(e) => setSlot(teamsRaw, e.target.value.replace(/[^0-9０-９]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)))} />
            </label>
            <button className="btn primary run-btn" disabled={teamsVal === null || courtsVal === null} onClick={runSplit}>実行</button>
          </div>
          {(teamsVal === null || courtsVal === null) && <p className="error small">1 以上の整数を入力してください（チーム数は 30 まで、コート数は 10 まで）。</p>}
        </section>
      )}

      {myTeam && (
        <section className={`card my-team g-${myTeam.gender}`}>
          <div className="my-team-head">
            <span className="muted small">あなたのチーム</span>
            <span className="my-team-no">{myTeam.no}</span>
            <span className="muted small">{myTeam.members.length}人</span>
          </div>
          <div className="my-team-members">
            {myTeam.members.map((m) => (
              <span key={m} className={`chip g-${people.get(m)?.gender ?? 'mixed'} ${m === backend.myUid ? 'me' : ''}`}>{people.get(m)?.name ?? '不明'}</span>
            ))}
          </div>
          {!isAdmin && teams && (
            <label className="pick">
              チームを選ぶ
              <select value={myTeam.no} onChange={(e) => pickTeam(Number(e.target.value))}>
                {teams.map((t) => <option key={t.no} value={t.no}>チーム {t.no}</option>)}
              </select>
            </label>
          )}
        </section>
      )}

      {isAdmin && draft && (
        <div className={`publish-bar ${unpublished ? 'warn' : ''}`}>
          <span>{unpublished ? '未公開の変更があります（メンバーには見えません）' : published?.teams ? '公開済み' : '未公開'}</span>
          <button className="btn small primary" onClick={publish} disabled={!unpublished}>チームを公開</button>
        </div>
      )}

      {!teams ? (
        <section className="card">
          <p className="muted">{isAdmin ? '「実行」でチーム分けします。チェックイン済みの人だけが対象です。' : 'チーム分けはまだ公開されていません。'}</p>
        </section>
      ) : (
        <TeamGrid teams={teams} editable={isAdmin && !!draft} onMove={moveMember} myUid={backend.myUid} />
      )}
    </div>
  );
}

function TeamGrid({ teams, editable, onMove, myUid }: { teams: Team[]; editable: boolean; onMove: (m: string, to: number) => void; myUid: string }) {
  const people = usePeople();
  const [moving, setMoving] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return (
    <>
      <div className="team-grid">
        {teams.map((t) => {
          const males = t.members.filter((m) => people.get(m)?.gender === 'male').length;
          return (
            <section
              key={t.no}
              className={`team-card g-${t.gender} ${over === t.no ? 'drop' : ''}`}
              onDragOver={(e) => { if (editable) { e.preventDefault(); setOver(t.no); } }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData('text/plain');
                if (id) onMove(id, t.no);
              }}
            >
              <div className="team-head">
                <span className="team-no">{t.no}</span>
                <span className="small muted">{t.gender === 'male' ? '男子' : t.gender === 'female' ? '女子' : '混合'} {t.members.length}人（男{males}・女{t.members.length - males}）</span>
              </div>
              <ul className="team-members">
                {t.members.map((m) => (
                  <li key={m}
                    className={`member g-${people.get(m)?.gender ?? 'mixed'} ${m === myUid ? 'me' : ''}`}
                    draggable={editable}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', m)}
                    onClick={() => editable && setMoving(m)}
                  >
                    {people.get(m)?.name ?? '不明'}{people.get(m)?.guest ? '（ゲスト）' : ''}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {editable && <p className="muted small">名前をドラッグするか、タップして移動先のチームを選べます。</p>}
      {moving && (
        <div className="sheet-backdrop" onClick={() => setMoving(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <p className="strong">{people.get(moving)?.name} の移動先</p>
            <div className="sheet-grid">
              {teams.map((t) => (
                <button key={t.no} className={`btn g-${t.gender}`} disabled={t.members.includes(moving)}
                  onClick={() => { onMove(moving, t.no); setMoving(null); }}>
                  {t.no}
                </button>
              ))}
            </div>
            <button className="btn block" onClick={() => setMoving(null)}>キャンセル</button>
          </div>
        </div>
      )}
    </>
  );
}

function MatchesTab({ date }: { date: string }) {
  const app = useApp();
  const { data, isAdmin, backend } = app;
  const { confirm } = useDialogs();
  const published = data.sessions[date];
  const draft = isAdmin ? data.drafts[date] : undefined;

  if (!isAdmin) {
    if (!published?.matches?.length) return <section className="card"><p className="muted">対戦表はまだ公開されていません。</p></section>;
    return <MatchTable rows={published.matches} editable={false} />;
  }
  if (!draft?.teams.length) return <section className="card"><p className="muted">先に「チーム」タブでチーム分けを実行してください。</p></section>;

  const rows = draft.matches;
  const unpublished = JSON.stringify(rows) !== JSON.stringify(published?.matches ?? null);

  const setRows = (next: typeof rows, alsoPublished = false) =>
    app.run(async () => {
      await backend.updateDrafts((all) => ({ ...all, [date]: { ...all[date], matches: next, updatedAt: Date.now() } }));
      if (alsoPublished && published?.matches) {
        await backend.updateShared({ sessions: (s) => ({ ...s, [date]: { ...s[date], matches: next } }) });
      }
    });

  const generate = async () => {
    if (rows.length && !(await confirm('今の対戦表を作り直しますか？（編集内容は消えます）', { okLabel: '作り直す' }))) return;
    await app.run(
      () => backend.updateDrafts((all) => ({ ...all, [date]: { ...all[date], matches: generateMatches(all[date].teams, all[date].settings), updatedAt: Date.now() } })),
      '対戦表を生成しました（未公開）',
    );
  };
  const publish = () =>
    app.run(
      () => backend.updateShared({ sessions: (s) => ({ ...s, [date]: { ...(s[date] ?? emptySession(date)), matches: rows, matchesPublishedAt: Date.now() } }) }),
      '対戦表を公開しました',
    );

  return (
    <div className="stack">
      <div className="row match-actions">
        <button className="btn primary" onClick={generate}>自動生成</button>
        <button className="btn primary" onClick={publish} disabled={!rows.length || !unpublished}>対戦表を公開</button>
      </div>
      <div className={`publish-bar ${unpublished ? 'warn' : ''}`}>
        <span>{unpublished ? '未公開の変更があります（メンバーには見えません）' : '公開済み'}</span>
      </div>
      {rows.length > 0 && (
        <MatchTable
          rows={rows}
          editable
          teamCount={draft.teams.length}
          onChange={(next, onlyDone) => setRows(next, onlyDone)}
          onRemoveRow={async (i) => {
            if (!(await confirm(`${i + 1}試合目を本当に削除しますか？`))) return;
            setRows(rows.filter((_, k) => k !== i));
          }}
        />
      )}
      {rows.length > 0 && (
        <button className="btn block" onClick={() => setRows([...rows, { courts: [{ a: 1, b: 2, gender: 'mixed' }], done: false }])}>＋ 試合を追加</button>
      )}
    </div>
  );
}

function RosterTab({ date }: { date: string }) {
  const app = useApp();
  const { data, backend } = app;
  const people = usePeople();
  const { confirm } = useDialogs();
  const roster = useRoster(date);
  const [guestName, setGuestName] = useState('');
  const [guestGender, setGuestGender] = useState<Gender>('male');
  const [addId, setAddId] = useState('');

  const updateRoster = (fn: (r: PublishedSession['roster']) => PublishedSession['roster'], msg?: string) =>
    app.run(() => backend.updateShared({ sessions: (s) => ({ ...s, [date]: { ...(s[date] ?? emptySession(date)), roster: fn((s[date] ?? emptySession(date)).roster) } }) }), msg);

  const remove = async (id: string) => {
    const name = people.get(id)?.name ?? '';
    if (!(await confirm(`${name} さんを当日名簿から本当に削除しますか？`))) return;
    const isGuest = id.startsWith('guest:');
    updateRoster((r) => (isGuest ? { ...r, added: r.added.filter((g) => g.id !== id) } : { ...r, removed: [...new Set([...r.removed, id])] }), '名簿から削除しました');
  };

  const notIn = data.members.filter((m) => !roster.players.some((p) => p.id === m.uid));

  return (
    <div className="stack">
      <section className="card">
        <h2 className="h3">チェックイン済み {roster.players.length}人</h2>
        <ul className="roster">
          {roster.players.map((p) => (
            <li key={p.id} className={`g-${p.gender}`}>
              <span>{p.name}{p.id.startsWith('guest:') ? '（ゲスト）' : ''}</span>
              <button className="btn xs danger-outline" onClick={() => remove(p.id)}>削除</button>
            </li>
          ))}
        </ul>
      </section>
      <section className="card form">
        <h2 className="h3">名簿に追加</h2>
        <div className="form-row">
          <select value={addId} onChange={(e) => setAddId(e.target.value)} aria-label="追加するメンバー">
            <option value="">メンバーを選ぶ</option>
            {notIn.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
          </select>
          <button className="btn" disabled={!addId} onClick={() => {
            const m = data.members.find((x) => x.uid === addId);
            if (!m) return;
            // アカウントのある人は「削除」を取り消す。未チェックインならゲスト扱いで追加
            const checked = data.memberStates[m.uid]?.checkins[date]?.status === 'in';
            updateRoster((r) => checked ? { ...r, removed: r.removed.filter((x) => x !== m.uid) } : { ...r, removed: r.removed.filter((x) => x !== m.uid), added: [...r.added, { id: `guest:${m.uid}`, name: m.name, gender: m.gender }] }, '追加しました');
            setAddId('');
          }}>追加</button>
        </div>
        <div className="form-row">
          <input placeholder="ゲストの名前" value={guestName} onChange={(e) => setGuestName(e.target.value)} maxLength={30} />
          <select value={guestGender} onChange={(e) => setGuestGender(e.target.value as Gender)} aria-label="性別">
            <option value="male">男</option>
            <option value="female">女</option>
          </select>
          <button className="btn" disabled={!guestName.trim()} onClick={() => {
            updateRoster((r) => ({ ...r, added: [...r.added, { id: uid('guest:'), name: guestName.trim(), gender: guestGender }] }), 'ゲストを追加しました');
            setGuestName('');
          }}>追加</button>
        </div>
      </section>
      {(roster.watching.length > 0 || roster.left.length > 0 || roster.removed.length > 0) && (
        <section className="card">
          {roster.watching.length > 0 && <p className="small"><b>見学:</b> {roster.watching.map((u) => people.get(u)?.name).join('、')}</p>}
          {roster.left.length > 0 && <p className="small"><b>チェックアウト済み:</b> {roster.left.map((u) => people.get(u)?.name).join('、')}</p>}
          {roster.removed.length > 0 && (
            <div className="small">
              <b>名簿から削除:</b>
              {roster.removed.map((u) => (
                <span key={u} className="chip">
                  {people.get(u)?.name}
                  <button className="link" onClick={() => updateRoster((r) => ({ ...r, removed: r.removed.filter((x) => x !== u) }), '名簿に戻しました')}>戻す</button>
                </span>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
