/**
 * 大規模サンプル「同好会」（ID 10000002）を Firestore に作成するスクリプト。
 * デモではなく、実際に参加・編集できるクラウドのコミュニティとして作る。
 * メンバーはすべてダミー名（実在の個人ではない）。
 *
 * 本番に投入:
 *   1. Firebase コンソールでサービスアカウントの秘密鍵を作成し、リポジトリ外に保存
 *   2. GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json npm run seed:dokokai
 * エミュレータで確認:
 *   npm run seed:dokokai:emulator
 *
 * 実行すると初期の管理者パスワードを一度だけ表示します（保存されるのはハッシュのみ）。
 * 既に ID 10000002 が存在する場合は何もしません。
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, type WriteBatch } from 'firebase-admin/firestore';
import { addDays, tokyoDate, weekday } from '../src/lib/date';
import { adminPasswordHash, randomPassword } from '../src/lib/crypto';
import { nameKey } from '../src/lib/normalize';
import { DEFAULT_GEAR, DEFAULT_MANUAL } from '../src/lib/manual';
import { dummyMembers } from '../src/lib/demo';
import { generateMatches, mulberry32, splitTeams } from '../src/lib/teams';
import { emptyMemberState, type CalItem, type MemberState, type NewsItem, type Practice, type PublishedSession, type TeamSettings } from '../src/lib/types';

const CID = '10000002';
const emulator = process.argv.includes('--emulator');

async function main() {
  if (emulator) {
    process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
    initializeApp({ projectId: 'demo-do-rules' });
  } else {
    initializeApp({ credential: applicationDefault() });
  }
  const db = getFirestore();
  const dirRef = db.doc(`communityDirectory/${CID}`);
  if ((await dirRef.get()).exists) {
    console.log(`ID ${CID} は既に存在するため、何もしませんでした。`);
    return;
  }

  const rnd = mulberry32(10000002);
  const today = tokyoDate();
  const now = Date.now();
  const members = dummyMembers(150, 0.4, 7, 'dokokai-');
  for (const m of members) m.nameKey = await nameKey(m.name);

  // 練習: 14 か月前から 2 か月先まで、月・水・土
  const schedules: CalItem[] = [];
  const start = addDays(today, -425);
  const end = addDays(today, 60);
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const w = weekday(d);
    if (w !== 1 && w !== 3 && w !== 6) continue;
    const sat = w === 6;
    schedules.push({
      id: `p-${d}`, kind: 'practice', date: d,
      title: sat ? '土曜練習' : '平日練習',
      start: sat ? '10:00' : '19:00', end: sat ? '13:00' : '21:30',
      place: sat ? '中央体育館' : '北区スポーツセンター', memo: '',
    } satisfies Practice);
  }
  schedules.push(
    { id: 'e-1', kind: 'event', date: addDays(today, 10), title: '交流試合', time: '13:00', place: '中央体育館', description: 'ダミーのイベントです。' },
    { id: 'e-2', kind: 'event', date: addDays(today, 24), title: '納会', time: '18:30', place: '未定', description: '' },
    { id: 'm-1', kind: 'memo', date: addDays(today, 3), body: 'ボール当番: 3 年生' },
  );

  const practices = schedules.filter((s): s is Practice => s.kind === 'practice');
  const states: Record<string, MemberState> = {};
  const rate: Record<string, number> = {};
  for (const m of members) {
    states[m.uid] = emptyMemberState();
    rate[m.uid] = 0.1 + rnd() * 0.55;
  }
  for (const p of practices.filter((x) => x.date < today)) {
    for (const m of members) if (rnd() < rate[m.uid]) states[m.uid].checkins[p.date] = { status: 'in', at: now };
  }
  for (const p of practices.filter((x) => x.date > today).slice(0, 6)) {
    for (const m of members) if (rnd() < 0.35) states[m.uid].rsvps.push(p.date);
  }

  // 直近 3 回の練習はチーム・対戦表を公開済みにする（6 チーム）
  const settings: TeamSettings = { mode: 'mixed', focus: 'male', mixed: { teams: 6, courts: 2 }, male: { teams: 4, courts: 1 }, female: { teams: 2, courts: 1 } };
  const sessions: Record<string, PublishedSession> = {};
  for (const p of practices.filter((x) => x.date < today).slice(-3)) {
    const players = members.filter((m) => states[m.uid].checkins[p.date]).map((m) => ({ id: m.uid, gender: m.gender, position: m.position, name: m.name }));
    const { teams } = splitTeams(players, settings, p.date.length + players.length);
    const matches = generateMatches(teams, settings).map((r) => ({ ...r, done: true }));
    sessions[p.date] = { date: p.date, roster: { added: [], removed: [] }, teams, teamsPublishedAt: now, moves: {}, matches, matchesPublishedAt: now };
  }

  const news: NewsItem[] = [
    { id: 'n-1', title: '「同好会」サンプルへようこそ', body: 'このコミュニティは動作確認用のサンプルです。メンバーはすべてダミーです。', dates: [], source: 'admin', author: '運営', createdAt: now },
    { id: 'n-2', title: `${Number(addDays(today, 10).slice(5, 7))}/${Number(addDays(today, 10).slice(8))}の予定が追加されました。`, body: '交流試合を追加しました。', dates: [addDays(today, 10)], source: 'auto', author: '運営', createdAt: now - 86400000 },
  ];

  const password = randomPassword();
  const passwordHash = await adminPasswordHash(CID, password);

  // 500 件ずつバッチで書き込む
  const writes: [string, Record<string, unknown>][] = [];
  writes.push([`communityDirectory/${CID}`, { name: '同好会', createdBy: 'seed', memberCount: members.length, updatedAt: now }]);
  writes.push([`communities/${CID}/admin/config`, { adminUids: [], createdBy: 'seed', updatedAt: now }]);
  writes.push([`communities/${CID}/admin/secret`, { passwordHash, updatedAt: now }]);
  const app = (k: string, value: unknown) => writes.push([`communities/${CID}/appState/${k}`, { value, version: 1, updatedAt: now, updatedBy: 'seed' }]);
  app('schedules', schedules);
  app('news', news);
  app('gear', DEFAULT_GEAR);
  app('gear-status', Object.fromEntries(DEFAULT_GEAR.map((g, i) => [g.id, { holder: i % 3 ? '部室' : members[i].name, status: i % 3 ? '保管中' : '持ち出し中', updatedAt: now, log: [] }])));
  app('manual', DEFAULT_MANUAL);
  app('community-meta', { name: '同好会' });
  for (const [date, s] of Object.entries(sessions)) writes.push([`communities/${CID}/sessions/${date}`, { value: s, version: 1, updatedAt: now, updatedBy: 'seed' }]);
  for (const m of members) {
    writes.push([`communities/${CID}/members/${m.uid}`, { ...m, updatedAt: now }]);
    writes.push([`communities/${CID}/memberNames/${m.nameKey}`, { uid: m.uid, updatedAt: now }]);
    writes.push([`communities/${CID}/memberState/${m.uid}`, { ...states[m.uid], updatedAt: now }]);
  }
  for (let i = 0; i < 12; i++) {
    const m = members[Math.floor(rnd() * members.length)];
    const month = Number(today.slice(5, 7));
    const bucket = `${today.slice(0, 4)}-${String(month % 2 ? month : month - 1).padStart(2, '0')}`;
    writes.push([`communities/${CID}/ratings/seed-${i}`, { bucket, score: 3 + Math.floor(rnd() * 3), comment: i % 4 === 0 ? 'サンプルのコメント' : '', gender: m.gender, year: m.year, createdAt: now }]);
  }

  let batch: WriteBatch = db.batch();
  let n = 0;
  for (const [path, data] of writes) {
    batch.set(db.doc(path), data);
    if (++n % 450 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  await batch.commit();

  console.log(`「同好会」（ID ${CID}）を作成しました。メンバー ${members.length} 人、練習 ${practices.length} 回、書き込み ${writes.length} 件。`);
  console.log('');
  console.log(`  初期の管理者パスワード: ${password}`);
  console.log('  ※ この表示は一度だけです。保存されるのはハッシュのみで、再表示できません。');
  console.log('  ※ アプリで ID 10000002 に参加し、メニュー「管理者になる」でこのパスワードを入力してください。');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
