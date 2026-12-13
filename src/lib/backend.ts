import type {
  CalItem, CommunityData, Gender, GearItem, GearStatus, Inquiry, ManualItem, MemberState, NewsItem,
  Position, PublishedSession, Rating, SessionDraft, Year,
} from './types';

export interface Profile {
  name: string;
  gender: Gender;
  year: Year;
  position: Position;
}

export interface SharedValues {
  schedules: CalItem[];
  news: NewsItem[];
  sessions: Record<string, PublishedSession>;
  gear: GearItem[];
  gearStatus: Record<string, GearStatus>;
  manual: ManualItem[];
}
export type SharedKey = keyof SharedValues;
export type SharedUpdaters = { [K in SharedKey]?: (v: SharedValues[K]) => SharedValues[K] };

/** 管理者だけが書けるキー（Firestore ルールと一致させる） */
export const ADMIN_KEYS: SharedKey[] = ['schedules', 'news', 'sessions', 'gear', 'manual'];

export class ConflictError extends Error {
  constructor() {
    super('他の端末で先に更新されていました。最新の内容を読み込んだので、もう一度操作してください。');
  }
}

export interface Backend {
  mode: 'demo' | 'cloud';
  communityId: string;
  myUid: string;
  subscribe(cb: (d: CommunityData) => void, onError: (e: Error) => void): () => void;
  updateShared(updaters: SharedUpdaters): Promise<void>;
  updateMyState(fn: (s: MemberState) => MemberState): Promise<void>;
  updateDrafts(fn: (d: Record<string, SessionDraft>) => Record<string, SessionDraft>): Promise<void>;
  sendInquiry(body: string): Promise<void>;
  listInquiries(): Promise<Inquiry[]>;
  deleteInquiry(id: string): Promise<void>;
  submitRating(r: Omit<Rating, 'id' | 'createdAt'>): Promise<void>;
  listRatings(): Promise<Rating[]>;
  surveyDone(): Promise<string[]>;
  markSurvey(bucket: string): Promise<void>;
  becomeAdmin(password: string): Promise<void>;
  resignAdmin(): Promise<void>;
  changeAdminPassword(password: string): Promise<void>;
  renameCommunity(name: string): Promise<void>;
  updateProfile(p: Profile): Promise<void>;
  leaveCommunity(): Promise<void>;
}
