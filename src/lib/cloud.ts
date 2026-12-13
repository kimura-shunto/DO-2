import {
  arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, increment, onSnapshot, runTransaction,
  setDoc, writeBatch, type DocumentReference, type Firestore, type Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword, deleteUser, sendPasswordResetEmail, signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import { fb } from './firebase';
import { adminPasswordHash, randomCommunityId, randomPassword, uid as newId } from './crypto';
import { nameKey } from './normalize';
import { DEFAULT_GEAR, DEFAULT_MANUAL } from './manual';
import {
  ADMIN_KEYS, ConflictError, type Backend, type Profile, type SharedKey, type SharedUpdaters, type SharedValues,
} from './backend';
import {
  emptyMemberState, type CommunityData, type Inquiry, type Member, type MemberState, type Rating, type SessionDraft,
} from './types';

/** appState のドキュメント ID（Firestore ルールと一致させる） */
const DOC_ID: Record<Exclude<SharedKey, 'sessions'>, string> = {
  schedules: 'schedules',
  news: 'news',
  gear: 'gear',
  gearStatus: 'gear-status',
  manual: 'manual',
};
const DEFAULTS: { [K in SharedKey]: SharedValues[K] } = {
  schedules: [],
  news: [],
  sessions: {},
  gear: [],
  gearStatus: {},
  manual: [],
};

const now = () => Date.now();
const cref = (db: Firestore, cid: string, ...path: string[]) => doc(db, 'communities', cid, ...path);

export class CloudBackend implements Backend {
  mode = 'cloud' as const;
  private versions = new Map<string, number>(); // ドキュメントパス -> version
  private latest: CommunityData;
  private db: Firestore;
  private emitNow: () => void = () => {};

  constructor(public communityId: string, public myUid: string) {
    this.db = fb().db;
    this.latest = {
      id: communityId, name: '', schedules: [], news: [], sessions: {}, gear: [], gearStatus: {}, manual: [],
      members: [], memberStates: {}, adminUids: [], drafts: {},
    };
  }

  subscribe(cb: (d: CommunityData) => void, onError: (e: Error) => void) {
    const db = this.db;
    const cid = this.communityId;
    const unsubs: Unsubscribe[] = [];
    let draftsUnsub: Unsubscribe | null = null;
    let scheduled = false;
    const emit = () => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        this.latest = { ...this.latest };
        cb(this.latest);
      });
    };
    const err = (e: Error) => onError(e);
    this.emitNow = emit;

    unsubs.push(onSnapshot(doc(db, 'communityDirectory', cid), (s) => {
      this.latest.name = (s.data()?.name as string) ?? '';
      emit();
    }, err));
    unsubs.push(onSnapshot(collection(db, 'communities', cid, 'appState'), (snap) => {
      for (const d of snap.docs) {
        const key = (Object.keys(DOC_ID) as (keyof typeof DOC_ID)[]).find((k) => DOC_ID[k] === d.id);
        this.versions.set(d.ref.path, (d.data().version as number) ?? 0);
        if (key) (this.latest as unknown as Record<string, unknown>)[key] = d.data().value ?? DEFAULTS[key];
      }
      emit();
    }, err));
    unsubs.push(onSnapshot(collection(db, 'communities', cid, 'sessions'), (snap) => {
      const sessions: CommunityData['sessions'] = {};
      for (const d of snap.docs) {
        this.versions.set(d.ref.path, (d.data().version as number) ?? 0);
        sessions[d.id] = d.data().value;
      }
      this.latest.sessions = sessions;
      emit();
    }, err));
    unsubs.push(onSnapshot(collection(db, 'communities', cid, 'members'), (snap) => {
      this.latest.members = snap.docs.map((d) => d.data() as Member).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
      emit();
    }, err));
    unsubs.push(onSnapshot(collection(db, 'communities', cid, 'memberState'), (snap) => {
      const m: Record<string, MemberState> = {};
      for (const d of snap.docs) m[d.id] = { ...emptyMemberState(), ...(d.data() as MemberState) };
      this.latest.memberStates = m;
      emit();
    }, err));
    unsubs.push(onSnapshot(cref(db, cid, 'admin', 'config'), (s) => {
      this.latest.adminUids = (s.data()?.adminUids as string[]) ?? [];
      const isAdmin = this.latest.adminUids.includes(this.myUid);
      if (isAdmin && !draftsUnsub) {
        draftsUnsub = onSnapshot(collection(db, 'communities', cid, 'drafts'), (snap) => {
          const drafts: Record<string, SessionDraft> = {};
          for (const d of snap.docs) {
            this.versions.set(d.ref.path, (d.data().version as number) ?? 0);
            drafts[d.id] = d.data().value;
          }
          this.latest.drafts = drafts;
          emit();
        }, () => { /* 権限が外れた直後は無視 */ });
      } else if (!isAdmin && draftsUnsub) {
        draftsUnsub();
        draftsUnsub = null;
        this.latest.drafts = {};
      }
      emit();
    }, err));
    return () => {
      unsubs.forEach((u) => u());
      draftsUnsub?.();
    };
  }

  /** version を確認してから書き込む。他端末が先に更新していたら ConflictError */
  private async versionedWrite(entries: { ref: DocumentReference; value: unknown | null }[]) {
    const uidNow = this.myUid;
    const written = await runTransaction(this.db, async (tx) => {
      const snaps = await Promise.all(entries.map((e) => tx.get(e.ref)));
      snaps.forEach((s, i) => {
        const server = s.exists() ? ((s.data().version as number) ?? 0) : 0;
        const known = this.versions.get(entries[i].ref.path) ?? 0;
        if (server !== known) throw new ConflictError();
      });
      return entries.map((e, i) => {
        const version = (snaps[i].exists() ? ((snaps[i].data()!.version as number) ?? 0) : 0) + 1;
        if (e.value === null) tx.delete(e.ref);
        else tx.set(e.ref, { value: e.value, version, updatedAt: now(), updatedBy: uidNow });
        return { path: e.ref.path, version: e.value === null ? 0 : version };
      });
    });
    // 連続操作で自分の書き込みを競合と誤判定しないよう、確定した version を即座に反映
    for (const w of written) this.versions.set(w.path, w.version);
  }

  async updateShared(u: SharedUpdaters) {
    const entries: { ref: DocumentReference; value: unknown | null }[] = [];
    const nextValues: Partial<Record<SharedKey, unknown>> = {};
    for (const key of Object.keys(u) as SharedKey[]) {
      const fn = u[key] as (v: unknown) => unknown;
      const current = structuredClone(this.latest[key] ?? DEFAULTS[key]);
      const next = fn(current);
      nextValues[key] = next;
      if (key === 'sessions') {
        const before = this.latest.sessions;
        const after = next as CommunityData['sessions'];
        for (const date of new Set([...Object.keys(before), ...Object.keys(after)])) {
          if (JSON.stringify(before[date]) === JSON.stringify(after[date])) continue;
          entries.push({ ref: cref(this.db, this.communityId, 'sessions', date), value: after[date] ?? null });
        }
      } else {
        entries.push({ ref: cref(this.db, this.communityId, 'appState', DOC_ID[key]), value: next });
      }
    }
    if (entries.length) await this.versionedWrite(entries);
    // 確定した内容を手元にも反映（スナップショット到着前の連続操作に備える）
    for (const key of Object.keys(nextValues) as SharedKey[]) (this.latest as unknown as Record<string, unknown>)[key] = nextValues[key];
    this.latest = { ...this.latest };
    this.emitNow();
  }

  async updateDrafts(fn: (d: Record<string, SessionDraft>) => Record<string, SessionDraft>) {
    const before = this.latest.drafts;
    const after = fn(structuredClone(before));
    const entries: { ref: DocumentReference; value: unknown | null }[] = [];
    for (const date of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (JSON.stringify(before[date]) === JSON.stringify(after[date])) continue;
      entries.push({ ref: cref(this.db, this.communityId, 'drafts', date), value: after[date] ?? null });
    }
    if (entries.length) await this.versionedWrite(entries);
    this.latest = { ...this.latest, drafts: after };
    this.emitNow();
  }

  async updateMyState(fn: (s: MemberState) => MemberState) {
    const ref = cref(this.db, this.communityId, 'memberState', this.myUid);
    const next = { ...fn(structuredClone(this.latest.memberStates[this.myUid] ?? emptyMemberState())), updatedAt: now() };
    await setDoc(ref, next);
    this.latest = { ...this.latest, memberStates: { ...this.latest.memberStates, [this.myUid]: next } };
    this.emitNow();
  }

  async sendInquiry(body: string) {
    await setDoc(cref(this.db, this.communityId, 'inquiries', newId('q')), { body, createdAt: now() });
  }
  async listInquiries() {
    const snap = await getDocs(collection(this.db, 'communities', this.communityId, 'inquiries'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Inquiry, 'id'>) })).sort((a, b) => b.createdAt - a.createdAt);
  }
  async deleteInquiry(id: string) {
    await deleteDoc(cref(this.db, this.communityId, 'inquiries', id));
  }
  async submitRating(r: Omit<Rating, 'id' | 'createdAt'>) {
    // 回答本文に UID は含めない（集計のみ表示）
    await setDoc(cref(this.db, this.communityId, 'ratings', newId('r')), { ...r, createdAt: now() });
  }
  async listRatings() {
    const snap = await getDocs(collection(this.db, 'communities', this.communityId, 'ratings'));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Rating, 'id'>) }));
  }
  async surveyDone() {
    const s = await getDoc(cref(this.db, this.communityId, 'surveyStatus', this.myUid));
    return (s.data()?.buckets as string[]) ?? [];
  }
  async markSurvey(bucket: string) {
    await setDoc(cref(this.db, this.communityId, 'surveyStatus', this.myUid), { buckets: arrayUnion(bucket), updatedAt: now() }, { merge: true });
  }

  async becomeAdmin(password: string) {
    const proof = await adminPasswordHash(this.communityId, password);
    const b = writeBatch(this.db);
    b.set(cref(this.db, this.communityId, 'adminClaims', this.myUid), { proof, at: now() });
    b.update(cref(this.db, this.communityId, 'admin', 'config'), { adminUids: arrayUnion(this.myUid), updatedAt: now() });
    try {
      await b.commit();
    } catch (e) {
      if ((e as { code?: string }).code === 'permission-denied') throw new Error('パスワードが違います');
      throw e;
    }
  }
  async resignAdmin() {
    if (this.latest.adminUids.length < 2) throw new Error('管理者が 1 人だけのため、管理者をやめられません');
    const b = writeBatch(this.db);
    b.update(cref(this.db, this.communityId, 'admin', 'config'), { adminUids: arrayRemove(this.myUid), updatedAt: now() });
    b.delete(cref(this.db, this.communityId, 'adminClaims', this.myUid));
    await b.commit();
  }
  async changeAdminPassword(password: string) {
    if (this.latest.adminUids.length < 2) throw new Error('管理者が 2 人以上いるときだけ変更できます');
    const passwordHash = await adminPasswordHash(this.communityId, password);
    await setDoc(cref(this.db, this.communityId, 'admin', 'secret'), { passwordHash, updatedAt: now() });
  }
  async renameCommunity(name: string) {
    const b = writeBatch(this.db);
    b.update(doc(this.db, 'communityDirectory', this.communityId), { name, updatedAt: now() });
    b.set(cref(this.db, this.communityId, 'appState', 'community-meta'), { value: { name }, version: 0, updatedAt: now(), updatedBy: this.myUid });
    await b.commit();
  }
  async updateProfile(p: Profile) {
    await saveProfile(this.db, this.communityId, this.myUid, p);
  }
  async leaveCommunity() {
    if (this.latest.adminUids.includes(this.myUid)) throw new Error('管理者のままでは離脱できません。先に「管理者をやめる」を行ってください（最後の管理者は離脱できません）');
    await leaveCommunity(this.communityId, this.myUid);
  }
}

// ---- アカウント・コミュニティ操作 ----

export async function signUp(email: string, password: string) {
  return createUserWithEmailAndPassword(fb().auth, email, password);
}
export async function signIn(email: string, password: string) {
  return signInWithEmailAndPassword(fb().auth, email, password);
}
export async function resetPin(email: string) {
  return sendPasswordResetEmail(fb().auth, email);
}
export async function logout() {
  return signOut(fb().auth);
}

export interface DirectoryEntry {
  id: string;
  name: string;
  memberCount: number;
}

export async function lookupCommunity(id: string): Promise<DirectoryEntry | null> {
  if (!/^\d{8}$/.test(id)) return null;
  const s = await getDoc(doc(fb().db, 'communityDirectory', id));
  if (!s.exists()) return null;
  return { id, name: s.data().name as string, memberCount: (s.data().memberCount as number) ?? 0 };
}

export async function myCommunities(uid: string): Promise<DirectoryEntry[]> {
  const s = await getDoc(doc(fb().db, 'users', uid));
  const ids = (s.data()?.communities as string[]) ?? [];
  const list = await Promise.all(ids.map((id) => lookupCommunity(id).catch(() => null)));
  return list.filter((x): x is DirectoryEntry => Boolean(x));
}

export class DuplicateNameError extends Error {
  constructor() {
    super('DUPLICATE_NAME');
  }
}

async function saveProfile(db: Firestore, cid: string, uid: string, p: Profile) {
  const key = await nameKey(p.name);
  await runTransaction(db, async (tx) => {
    const memberRef = cref(db, cid, 'members', uid);
    const nameRef = cref(db, cid, 'memberNames', key);
    const [mSnap, nSnap] = await Promise.all([tx.get(memberRef), tx.get(nameRef)]);
    if (nSnap.exists() && nSnap.data().uid !== uid) throw new DuplicateNameError();
    const oldKey = mSnap.data()?.nameKey as string | undefined;
    if (oldKey && oldKey !== key) tx.delete(cref(db, cid, 'memberNames', oldKey));
    if (!nSnap.exists()) tx.set(nameRef, { uid, updatedAt: now() });
    tx.set(memberRef, { uid, name: p.name.trim(), gender: p.gender, year: p.year, position: p.position, nameKey: key, updatedAt: now() } satisfies Member);
  });
}

export async function joinCommunity(cid: string, uid: string, p: Profile) {
  const db = fb().db;
  const key = await nameKey(p.name);
  await runTransaction(db, async (tx) => {
    const dirRef = doc(db, 'communityDirectory', cid);
    const memberRef = cref(db, cid, 'members', uid);
    const nameRef = cref(db, cid, 'memberNames', key);
    const [dSnap, mSnap, nSnap] = await Promise.all([tx.get(dirRef), tx.get(memberRef), tx.get(nameRef)]);
    if (!dSnap.exists()) throw new Error('このコミュニティ ID は見つかりません');
    if (nSnap.exists() && nSnap.data().uid !== uid) throw new DuplicateNameError();
    if (!nSnap.exists()) tx.set(nameRef, { uid, updatedAt: now() });
    tx.set(memberRef, { uid, name: p.name.trim(), gender: p.gender, year: p.year, position: p.position, nameKey: key, updatedAt: now() } satisfies Member);
    if (!mSnap.exists()) {
      tx.set(cref(db, cid, 'memberState', uid), { ...emptyMemberState(), updatedAt: now() });
      tx.update(dirRef, { memberCount: increment(1), updatedAt: now() });
    }
    tx.set(doc(db, 'users', uid), { communities: arrayUnion(cid), updatedAt: now() }, { merge: true });
  });
}

export async function isMember(cid: string, uid: string): Promise<boolean> {
  const s = await getDoc(cref(fb().db, cid, 'members', uid));
  return s.exists();
}

/** 新規コミュニティ作成。ID はトランザクションで未使用を確認してから確保する */
export async function createCommunity(name: string, uid: string, p: Profile, fixedId?: string): Promise<{ id: string; password: string }> {
  const db = fb().db;
  const password = randomPassword();
  const key = await nameKey(p.name);
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = fixedId ?? randomCommunityId();
    const passwordHash = await adminPasswordHash(id, password);
    try {
      await runTransaction(db, async (tx) => {
        const dirRef = doc(db, 'communityDirectory', id);
        const d = await tx.get(dirRef);
        if (d.exists()) throw new Error('ID_TAKEN');
        const t = now();
        tx.set(dirRef, { name: name.trim(), createdBy: uid, memberCount: 1, updatedAt: t });
        tx.set(cref(db, id, 'admin', 'config'), { adminUids: [uid], createdBy: uid, updatedAt: t });
        tx.set(cref(db, id, 'admin', 'secret'), { passwordHash, updatedAt: t });
        tx.set(cref(db, id, 'memberNames', key), { uid, updatedAt: t });
        tx.set(cref(db, id, 'members', uid), { uid, name: p.name.trim(), gender: p.gender, year: p.year, position: p.position, nameKey: key, updatedAt: t } satisfies Member);
        tx.set(cref(db, id, 'memberState', uid), { ...emptyMemberState(), updatedAt: t });
        const init: [string, unknown][] = [
          ['schedules', []], ['news', []], ['gear', DEFAULT_GEAR], ['gear-status', {}], ['manual', DEFAULT_MANUAL],
          ['community-meta', { name: name.trim() }],
        ];
        for (const [k, v] of init) tx.set(cref(db, id, 'appState', k), { value: v, version: 1, updatedAt: t, updatedBy: uid });
        tx.set(doc(db, 'users', uid), { communities: arrayUnion(id), updatedAt: t }, { merge: true });
      });
      return { id, password };
    } catch (e) {
      if ((e as Error).message === 'ID_TAKEN' && !fixedId) continue;
      if ((e as Error).message === 'ID_TAKEN') throw new Error(`ID ${fixedId} は既に使われています`);
      throw e;
    }
  }
  throw new Error('ID の発行に失敗しました。もう一度お試しください');
}

export async function leaveCommunity(cid: string, uid: string) {
  const db = fb().db;
  const m = await getDoc(cref(db, cid, 'members', uid));
  const b = writeBatch(db);
  if (m.exists()) {
    b.delete(cref(db, cid, 'members', uid));
    const key = m.data().nameKey as string | undefined;
    if (key) b.delete(cref(db, cid, 'memberNames', key));
    b.delete(cref(db, cid, 'memberState', uid));
    b.update(doc(db, 'communityDirectory', cid), { memberCount: increment(-1), updatedAt: now() });
  }
  b.set(doc(db, 'users', uid), { communities: arrayRemove(cid), updatedAt: now() }, { merge: true });
  await b.commit();
}

/** アカウント退会。どこかで管理者なら拒否する（最後の管理者を消さないため） */
export async function deleteAccount(uid: string) {
  const db = fb().db;
  const s = await getDoc(doc(db, 'users', uid));
  const ids = (s.data()?.communities as string[]) ?? [];
  for (const cid of ids) {
    const c = await getDoc(cref(db, cid, 'admin', 'config')).catch(() => null);
    if (c?.data()?.adminUids?.includes(uid)) throw new Error('管理者になっているコミュニティがあります。先に管理者をやめてください（最後の管理者は退会できません）');
  }
  for (const cid of ids) await leaveCommunity(cid, uid);
  await deleteDoc(doc(db, 'users', uid));
  const user = fb().auth.currentUser;
  if (user) await deleteUser(user);
}

export { ADMIN_KEYS };
