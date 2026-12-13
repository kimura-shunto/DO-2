import { addDays, weekday } from './date';
import { DEFAULT_GEAR, DEFAULT_MANUAL } from './manual';
import { generateMatches, mulberry32, splitTeams, type Player } from './teams';
import {
  emptyMemberState, POSITIONS, YEARS,
  type CalItem, type CommunityData, type Gender, type GearStatus, type Member, type MemberState, type NewsItem,
  type Practice, type Rating, type TeamSettings,
} from './types';
import { normalizeName } from './normalize';
import type { Backend, Profile, SharedUpdaters } from './backend';

export const DEMO_ID = '10000001';
export const DEMO_DATES = ['2026-12-10', '2026-12-11'] as const;
export type DemoDate = (typeof DEMO_DATES)[number];
export const DEMO_NOW_TIME = '19:30';
export const DEMO_ME = 'demo-me';
export const DEMO_ADMIN_PASSWORD = 'demo1234';

const SURNAMES = ['佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '佐々木', '山口', '松本', '井上', '木下', '林', '清水', '森', '池田', '橋本', '阿部', '石川', '前田', '藤田', '岡田', '後藤', '長谷川', '村上', '近藤', '石井', '坂本', '遠藤', '青木', '藤井'];
const MALE = ['蓮', '湊', '大翔', '悠真', '陽翔', '樹', '颯', '蒼', '律', '朝陽', '奏太', '健太', '翔', '拓海', '大和', '隼人', '亮', '誠', '直人', '啓介'];
const FEMALE = ['陽葵', '凛', '結菜', '咲良', '芽依', '美桜', '紬', '葵', '心春', '彩花', '莉子', '優奈', '真央', '七海', '千尋', '遥', '美咲', '楓', '玲奈', '沙希'];

/** 決定的なダミーメンバー（実在の個人ではない） */
export function dummyMembers(count: number, femaleRatio: number, seed: number, prefix: string): Member[] {
  const rnd = mulberry32(seed);
  const used = new Set<string>();
  const out: Member[] = [];
  for (let i = 0; out.length < count; i++) {
    const gender: Gender = rnd() < femaleRatio ? 'female' : 'male';
    const given = (gender === 'male' ? MALE : FEMALE)[Math.floor(rnd() * 20)];
    const name = `${SURNAMES[Math.floor(rnd() * SURNAMES.length)]} ${given}`;
    if (used.has(name)) continue;
    used.add(name);
    out.push({
      uid: `${prefix}${String(i).padStart(3, '0')}`,
      name,
      gender,
      year: YEARS[Math.floor(rnd() * 6)],
      position: POSITIONS[Math.floor(rnd() * 4)],
      nameKey: normalizeName(name),
      updatedAt: 0,
    });
  }
  return out;
}

function practice(date: string, i: number): Practice {
  const sat = weekday(date) === 6;
  return {
    id: `p-${date}`,
    kind: 'practice',
    date,
    title: sat ? '土曜練習' : '平日練習',
    start: sat ? '13:00' : '18:30',
    end: sat ? '17:00' : '21:30',
    place: sat ? '大学 第 2 体育館' : i % 2 ? '市民体育館 メインアリーナ' : '市民体育館 サブアリーナ',
    memo: sat ? '体育館シューズ必須。13:00 から準備。' : '',
  };
}

export function buildDemoData(): CommunityData {
  const rnd = mulberry32(20261210);
  const me: Member = { uid: DEMO_ME, name: 'デモ ユーザー', gender: 'male', year: 'B3', position: 'フォワード', nameKey: normalizeName('デモ ユーザー'), updatedAt: 0 };
  const others = dummyMembers(71, 0.45, 42, 'demo-');
  const members = [me, ...others];

  // 練習: 2025-04 から 2027-01 の火・木・土。12/11（金）は練習なし
  const schedules: CalItem[] = [];
  let i = 0;
  for (let d = '2025-04-01'; d <= '2027-01-31'; d = addDays(d, 1)) {
    const w = weekday(d);
    if (w === 2 || w === 4 || w === 6) schedules.push(practice(d, i++));
  }
  schedules.push(
    { id: 'e1', kind: 'event', date: '2026-12-19', title: '忘年会', time: '19:00', place: '駅前 居酒屋', description: '会費 3,500 円。参加は 12/15 までに。' },
    { id: 'e2', kind: 'event', date: '2026-12-26', title: '年内最終 3on3 大会', time: '13:00', place: '大学 第 2 体育館', description: '3 人 1 組。ペアは当日抽選。' },
    { id: 'e3', kind: 'event', date: '2026-12-26', title: '大掃除', time: '16:30', place: '部室', description: 'ビブス洗濯も。' },
    { id: 'e4', kind: 'event', date: '2027-01-09', title: '新年初練・餅つき', time: '13:00', place: '大学 第 2 体育館', description: '' },
    { id: 'e5', kind: 'event', date: '2026-12-05', title: '他大学との交流戦', time: '10:00', place: '県立体育館', description: '集合 9:30。' },
    { id: 'memo1', kind: 'memo', date: '2026-12-10', body: '体育館の鍵は 18:15 に受付で受け取り。' },
    { id: 'memo2', kind: 'memo', date: '2026-12-17', body: 'ビブス当番: 2 年生' },
    { id: 'memo3', kind: 'memo', date: '2026-12-11', body: '練習なし（体育館点検日）' },
  );

  // 出席データ
  const memberStates: Record<string, MemberState> = {};
  const rate: Record<string, number> = {};
  for (const m of members) {
    memberStates[m.uid] = emptyMemberState();
    rate[m.uid] = m.uid === DEMO_ME ? 0.62 : 0.2 + rnd() * 0.6;
  }
  const pastPractices = schedules.filter((s) => s.kind === 'practice' && s.date < '2026-12-10');
  const AT = Date.UTC(2026, 0, 1);
  for (const p of pastPractices) {
    for (const m of members) {
      if (rnd() < rate[m.uid]) memberStates[m.uid].checkins[p.date] = { status: rnd() < 0.15 ? 'out' : 'in', at: AT };
    }
  }
  // 12/10 は 68 人がチェックイン済み（男女混在）
  const todayIn = members.slice(0, 68);
  for (const m of todayIn) memberStates[m.uid].checkins['2026-12-10'] = { status: 'in', at: Date.UTC(2026, 11, 10, 9, 40) };
  memberStates[members[68].uid].checkins['2026-12-10'] = { status: 'watch', at: Date.UTC(2026, 11, 10, 9, 45) };
  // 参加予定（ハート）
  for (const m of members) {
    for (const d of ['2026-12-12', '2026-12-15', '2026-12-17', '2026-12-19']) if (rnd() < 0.5) memberStates[m.uid].rsvps.push(d);
  }
  memberStates[DEMO_ME].rsvps.push('2026-12-10', '2026-12-12', '2026-12-19');

  // 12/10 のチーム・対戦表（公開済み）
  const players: Player[] = todayIn.map((m) => ({ id: m.uid, gender: m.gender, position: m.position, name: m.name }));
  const settings: TeamSettings = {
    mode: 'separate',
    focus: 'male',
    mixed: { teams: 8, courts: 2 },
    male: { teams: 4, courts: 1 },
    female: { teams: 4, courts: 1 },
  };
  const { teams } = splitTeams(players, settings, 1210);
  const matches = generateMatches(teams, settings);
  matches[0].done = true;
  matches[1].done = true;
  const pubAt = Date.UTC(2026, 11, 10, 9, 50);
  const sessions: CommunityData['sessions'] = {
    '2026-12-10': {
      date: '2026-12-10',
      roster: { added: [{ id: 'guest:ob1', name: 'OB 山下（ゲスト）', gender: 'male' }], removed: [] },
      teams,
      teamsPublishedAt: pubAt,
      moves: {},
      matches,
      matchesPublishedAt: pubAt,
    },
  };
  teams[0].members.push('guest:ob1');

  const news: NewsItem[] = [
    { id: 'n1', title: '12/10 のチーム分けと対戦表を公開しました', body: '今日は 8 チーム・2 コートで回します。TODAY の「チーム」「対戦表」から確認してください。', dates: ['2026-12-10'], source: 'admin', author: '運営', createdAt: Date.UTC(2026, 11, 10, 9, 51) },
    { id: 'n2', title: '12/11の予定が変更されました。', body: '12/11の予定が変更されました。体育館点検のため練習はありません。', dates: ['2026-12-11'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 11, 8, 3) },
    { id: 'n3', title: '忘年会の出欠締切は 12/15 です', body: '12/19（土）19:00 から駅前の居酒屋で忘年会を行います。会費 3,500 円。参加する人はカレンダーの 12/19 にハートを付けてください。', dates: ['2026-12-19'], source: 'admin', author: '運営', createdAt: Date.UTC(2026, 11, 6, 11) },
    { id: 'n4', title: '1/5、1/7、1/9の予定が追加されました。', body: '1/5、1/7、1/9の予定が追加されました。', dates: ['2027-01-05', '2027-01-07', '2027-01-09'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 11, 3, 12) },
    { id: 'n5', title: '12/26の予定が追加されました。', body: '12/26の予定が追加されました。年内最終 3on3 大会と大掃除です。', dates: ['2026-12-26'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 11, 1, 12) },
    { id: 'n6', title: 'ボール 7 号 C の空気が抜けています', body: '次の練習で空気入れを持ってきます。', dates: [], source: 'admin', author: '運営', createdAt: Date.UTC(2026, 10, 28, 12) },
    { id: 'n7', title: '12/5の予定が追加されました。', body: '12/5の予定が追加されました。他大学との交流戦です。', dates: ['2026-12-05'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 10, 20, 12) },
    { id: 'n8', title: '11/14の予定が変更されました。', body: '11/14の予定が変更されました。開始が 13:30 になります。', dates: ['2026-11-14'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 10, 10, 12) },
    { id: 'n9', title: '冬季の体育館利用ルール', body: '暖房は 21:00 で切れます。片付けは 21:20 までに終わらせてください。', dates: [], source: 'admin', author: '運営', createdAt: Date.UTC(2026, 10, 2, 12) },
    { id: 'n10', title: '10/31の予定が追加されました。', body: '10/31の予定が追加されました。ハロウィン 3on3 です。', dates: ['2026-10-31'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 9, 20, 12) },
    { id: 'n11', title: '10/1、10/3の予定が変更されました。', body: '10/1、10/3の予定が変更されました。', dates: ['2026-10-01', '2026-10-03'], source: 'auto', author: '運営', createdAt: Date.UTC(2026, 8, 25, 12) },
    { id: 'n12', title: '新入部員歓迎会のお礼', body: '参加ありがとうございました。', dates: [], source: 'admin', author: '運営', createdAt: Date.UTC(2026, 8, 18, 12) },
    // 3 か月より前（表示時に整理される）
    { id: 'n13', title: '夏合宿のお知らせ', body: '8/20–8/22 に合宿を行います。', dates: ['2026-08-20'], source: 'admin', author: '運営', createdAt: Date.UTC(2026, 6, 1, 12) },
  ];

  const gearStatus: Record<string, GearStatus> = {};
  const holders = ['部室', '佐藤 蓮', '部室', '田中 陽葵', '部室', '鈴木 湊', '部室', '部室', '部室', '高橋 結菜'];
  DEFAULT_GEAR.forEach((g, idx) => {
    const holder = holders[idx];
    gearStatus[g.id] = {
      holder,
      status: holder === '部室' ? '保管中' : '持ち出し中',
      updatedAt: Date.UTC(2026, 11, 8 + (idx % 3), 12),
      log: [{ at: Date.UTC(2026, 11, 8 + (idx % 3), 12), text: holder === '部室' ? '部室に返却' : `${holder} が持ち帰り` }],
    };
  });

  return {
    id: DEMO_ID,
    name: 'デモ',
    schedules,
    news,
    sessions,
    gear: DEFAULT_GEAR.map((g) => ({ ...g })),
    gearStatus,
    manual: DEFAULT_MANUAL.map((m) => ({ ...m })),
    members,
    memberStates,
    adminUids: ['demo-000'],
    drafts: { '2026-12-10': { date: '2026-12-10', settings, teams: structuredClone(teams), matches: structuredClone(matches), moves: {}, updatedAt: pubAt } },
  };
}

export const DEMO_RATINGS: Rating[] = [
  { id: 'r1', bucket: '2026-09', score: 5, comment: '対戦表が見やすくなった', gender: 'male', year: 'B2', createdAt: Date.UTC(2026, 9, 1) },
  { id: 'r2', bucket: '2026-09', score: 4, comment: '', gender: 'female', year: 'B1', createdAt: Date.UTC(2026, 9, 2) },
  { id: 'r3', bucket: '2026-09', score: 3, comment: '練習開始をもう少し早く', gender: 'male', year: 'B4', createdAt: Date.UTC(2026, 9, 3) },
  { id: 'r4', bucket: '2026-11', score: 5, comment: 'チーム分けが速い', gender: 'female', year: 'B3', createdAt: Date.UTC(2026, 10, 10) },
  { id: 'r5', bucket: '2026-11', score: 4, comment: '', gender: 'female', year: 'M1', createdAt: Date.UTC(2026, 10, 12) },
  { id: 'r6', bucket: '2026-11', score: 4, comment: '備品の場所がわかって便利', gender: 'male', year: 'B1', createdAt: Date.UTC(2026, 10, 14) },
];

function localId(): string {
  const KEY = 'do-demo-local-id';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}

/** Firebase に書き込まないデモ用バックエンド。再読み込みすると初期状態に戻る */
export class DemoBackend implements Backend {
  mode = 'demo' as const;
  communityId = DEMO_ID;
  myUid = DEMO_ME;
  private data = buildDemoData();
  private listeners = new Set<(d: CommunityData) => void>();
  private inquiries = [
    { id: 'q1', body: '土曜練習の開始時間をもう少し遅くできませんか？', createdAt: Date.UTC(2026, 11, 7, 12) },
    { id: 'q2', body: '女子更衣室の鍵の場所を教えてください。', createdAt: Date.UTC(2026, 11, 9, 12) },
  ];
  private ratings = [...DEMO_RATINGS];

  subscribe(cb: (d: CommunityData) => void) {
    this.listeners.add(cb);
    cb(this.data);
    return () => this.listeners.delete(cb);
  }
  private emit() {
    this.data = { ...this.data };
    this.listeners.forEach((l) => l(this.data));
  }
  async updateShared(u: SharedUpdaters) {
    const d = this.data as unknown as Record<string, unknown>;
    for (const [k, fn] of Object.entries(u)) d[k] = (fn as (v: unknown) => unknown)(structuredClone(d[k]));
    this.emit();
  }
  async updateMyState(fn: (s: MemberState) => MemberState) {
    this.data.memberStates = { ...this.data.memberStates, [DEMO_ME]: { ...fn(structuredClone(this.data.memberStates[DEMO_ME] ?? emptyMemberState())), updatedAt: Date.now() } };
    this.emit();
  }
  async updateDrafts(fn: (d: CommunityData['drafts']) => CommunityData['drafts']) {
    if (!this.data.adminUids.includes(DEMO_ME)) throw new Error('管理者のみ操作できます');
    this.data.drafts = fn(structuredClone(this.data.drafts));
    this.emit();
  }
  async sendInquiry(body: string) {
    this.inquiries.push({ id: `q${Date.now()}`, body, createdAt: Date.now() });
  }
  async listInquiries() {
    return [...this.inquiries].sort((a, b) => b.createdAt - a.createdAt);
  }
  async deleteInquiry(id: string) {
    this.inquiries = this.inquiries.filter((q) => q.id !== id);
  }
  async submitRating(r: Omit<Rating, 'id' | 'createdAt'>) {
    this.ratings.push({ ...r, id: `r${Date.now()}`, createdAt: Date.now() });
  }
  async listRatings() {
    return this.ratings;
  }
  private surveyKey() {
    return `do-demo-survey:${localId()}`;
  }
  async surveyDone() {
    try {
      return JSON.parse(localStorage.getItem(this.surveyKey()) ?? '[]') as string[];
    } catch {
      return [];
    }
  }
  async markSurvey(bucket: string) {
    const done = await this.surveyDone();
    try {
      localStorage.setItem(this.surveyKey(), JSON.stringify([...new Set([...done, bucket])]));
    } catch {
      /* 保存できない環境では何もしない */
    }
  }
  async becomeAdmin(password: string) {
    if (password !== DEMO_ADMIN_PASSWORD) throw new Error('パスワードが違います');
    this.data.adminUids = [...new Set([...this.data.adminUids, DEMO_ME])];
    this.emit();
  }
  async resignAdmin() {
    if (this.data.adminUids.length < 2) throw new Error('管理者が 1 人だけのため、管理者をやめられません');
    this.data.adminUids = this.data.adminUids.filter((u) => u !== DEMO_ME);
    this.emit();
  }
  async changeAdminPassword() {
    if (this.data.adminUids.length < 2) throw new Error('管理者が 2 人以上いるときだけ変更できます');
    // デモではパスワードを変更しない（説明用の固定値）
  }
  async renameCommunity(name: string) {
    this.data.name = name;
    this.emit();
  }
  async updateProfile(p: Profile) {
    const key = normalizeName(p.name);
    if (this.data.members.some((m) => m.uid !== DEMO_ME && m.nameKey === key)) throw new Error('DUPLICATE_NAME');
    this.data.members = this.data.members.map((m) => (m.uid === DEMO_ME ? { ...m, ...p, nameKey: key } : m));
    this.emit();
  }
  async leaveCommunity() {
    throw new Error('デモからは離脱できません。コミュニティの切り替えから別のコミュニティを選んでください。');
  }
}

