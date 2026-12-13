export type Gender = 'male' | 'female';
export type CourtGender = 'male' | 'female' | 'mixed';
export const YEARS = ['B1', 'B2', 'B3', 'B4', 'M1', 'M2', 'その他'] as const;
export type Year = (typeof YEARS)[number];
export const POSITIONS = ['ガード', 'フォワード', 'センター', 'その他'] as const;
export type Position = (typeof POSITIONS)[number];

export interface Member {
  uid: string;
  name: string;
  gender: Gender;
  year: Year;
  position: Position;
  nameKey: string;
  updatedAt: number;
}

/** 当日名簿で管理者が追加するゲスト（アカウントなし） */
export interface Guest {
  id: string; // "guest:xxxx"
  name: string;
  gender: Gender;
}

export interface Practice {
  id: string;
  kind: 'practice';
  date: string; // YYYY-MM-DD
  title: string;
  start: string; // HH:mm
  end: string;
  place: string;
  memo: string;
}
export interface EventItem {
  id: string;
  kind: 'event';
  date: string;
  title: string;
  time: string;
  place: string;
  description: string;
}
export interface MemoItem {
  id: string;
  kind: 'memo';
  date: string;
  body: string;
}
export type CalItem = Practice | EventItem | MemoItem;

export interface NewsItem {
  id: string;
  title: string;
  body: string;
  dates: string[];
  source: 'auto' | 'admin';
  author: string;
  createdAt: number;
}

export interface Team {
  no: number;
  gender: CourtGender;
  members: string[]; // uid または guest:id
}
export interface Court {
  a: number;
  b: number;
  gender: CourtGender;
}
export interface MatchRow {
  courts: Court[];
  done: boolean;
}

export interface TeamSettings {
  mode: 'mixed' | 'separate';
  focus: Gender; // 別のとき、どちらの数値を編集中か
  mixed: { teams: number; courts: number };
  male: { teams: number; courts: number };
  female: { teams: number; courts: number };
}

/** 管理者だけが読み書きする当日のドラフト */
export interface SessionDraft {
  date: string;
  settings: TeamSettings;
  teams: Team[];
  matches: MatchRow[];
  moves: Record<string, number>; // memberId -> 管理者が移動した時刻
  updatedAt: number;
}

/** メンバーに公開される当日の記録 */
export interface PublishedSession {
  date: string;
  roster: { added: Guest[]; removed: string[] };
  teams: Team[] | null;
  teamsPublishedAt: number;
  moves: Record<string, number>;
  matches: MatchRow[] | null;
  matchesPublishedAt: number;
}

export type CheckStatus = 'in' | 'out' | 'watch';
export interface CheckRecord {
  status: CheckStatus;
  at: number;
}

/** 各メンバー本人だけが書き込める状態 */
export interface MemberState {
  rsvps: string[]; // ハートを付けた日付
  checkins: Record<string, CheckRecord>;
  teamPicks: Record<string, { team: number; at: number }>;
  updatedAt: number;
}

export interface GearItem {
  id: string;
  name: string;
  label: string; // 個数または識別名
}
export interface GearStatus {
  holder: string;
  status: string;
  updatedAt: number;
  log: { at: number; text: string }[];
}

export interface ManualItem {
  id: string;
  title: string;
  body: string;
}

export interface Inquiry {
  id: string;
  body: string;
  createdAt: number;
}

export interface Rating {
  id: string;
  bucket: string;
  score: number;
  comment: string;
  gender: Gender;
  year: Year;
  createdAt: number;
}

export interface CommunityData {
  id: string;
  name: string;
  schedules: CalItem[];
  news: NewsItem[];
  sessions: Record<string, PublishedSession>;
  gear: GearItem[];
  gearStatus: Record<string, GearStatus>;
  manual: ManualItem[];
  members: Member[];
  memberStates: Record<string, MemberState>;
  adminUids: string[];
  drafts: Record<string, SessionDraft>;
}

export const emptyMemberState = (): MemberState => ({ rsvps: [], checkins: {}, teamPicks: {}, updatedAt: 0 });
