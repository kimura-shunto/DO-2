import { createContext, useContext } from 'react';
import type { Backend } from './lib/backend';
import type { DirectoryEntry } from './lib/cloud';
import type { DemoDate } from './lib/demo';
import type { CommunityData, Guest, Member } from './lib/types';

export type Tab = 'top' | 'today' | 'history';
export type Page = null | 'news' | 'gear' | 'manual' | 'inquiry' | 'ratings' | 'community' | 'admin' | 'account';
export type SyncState = 'demo' | 'syncing' | 'synced' | 'offline' | 'error';

export interface AppCtxValue {
  backend: Backend;
  data: CommunityData;
  me: Member;
  isAdmin: boolean;
  today: string;
  nowTime: () => string;
  demoDate: DemoDate | null;
  setDemoDate: (d: DemoDate) => void;
  sync: SyncState;
  syncMessage: string;
  run: (fn: () => Promise<unknown>, okMessage?: string) => Promise<boolean>;
  tab: Tab;
  setTab: (t: Tab) => void;
  page: Page;
  openPage: (p: Page) => void;
  account: { uid: string; email: string | null } | null;
  communities: DirectoryEntry[];
  switchCommunity: (id: string) => void;
  openSwitcher: () => void;
  firebaseReady: boolean;
}

export const AppCtx = createContext<AppCtxValue | null>(null);
export const useApp = () => useContext(AppCtx)!;

/** ID から名前・性別を引く（メンバーと当日のゲスト） */
export function usePeople() {
  const { data } = useApp();
  const byId = new Map<string, { name: string; gender: Member['gender']; guest?: boolean }>();
  for (const m of data.members) byId.set(m.uid, { name: m.name, gender: m.gender });
  for (const s of Object.values(data.sessions)) for (const g of s.roster.added) byId.set(g.id, { name: g.name, gender: g.gender, guest: true });
  return byId;
}

export type { Guest };
