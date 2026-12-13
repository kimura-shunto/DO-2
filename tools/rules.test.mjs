// Firestore ルールの検証（Firebase エミュレータで実行）
// 実行: cd tools && npm install && npm run test:rules
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, arrayUnion, arrayRemove, increment, collection, getDocs,
} from 'firebase/firestore';

const CID = '12345678';
const hash = (pw) => createHash('sha256').update(`do-admin:${CID}:${pw}`).digest('hex');
const PW = 'InitialPw123';
let env;

const db = (uid) => (uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore());
const c = (d, ...p) => doc(d, 'communities', CID, ...p);

async function createCommunity(uid) {
  const d = db(uid);
  const b = writeBatch(d);
  const t = Date.now();
  b.set(doc(d, 'communityDirectory', CID), { name: 'テスト', createdBy: uid, memberCount: 1, updatedAt: t });
  b.set(c(d, 'admin', 'config'), { adminUids: [uid], createdBy: uid, updatedAt: t });
  b.set(c(d, 'admin', 'secret'), { passwordHash: hash(PW), updatedAt: t });
  b.set(c(d, 'memberNames', `key-${uid}`), { uid, updatedAt: t });
  b.set(c(d, 'members', uid), { uid, name: `名前${uid}`, gender: 'male', year: 'B1', position: 'ガード', nameKey: `key-${uid}`, updatedAt: t });
  b.set(c(d, 'memberState', uid), { rsvps: [], checkins: {}, teamPicks: {}, updatedAt: t });
  for (const k of ['schedules', 'news', 'gear', 'gear-status', 'manual', 'community-meta']) {
    b.set(c(d, 'appState', k), { value: [], version: 1, updatedAt: t, updatedBy: uid });
  }
  b.set(doc(d, 'users', uid), { communities: arrayUnion(CID), updatedAt: t }, { merge: true });
  return b.commit();
}

async function join(uid, key = `key-${uid}`) {
  const d = db(uid);
  return runTransaction(d, async (tx) => {
    const dir = doc(d, 'communityDirectory', CID);
    await tx.get(dir);
    await tx.get(c(d, 'members', uid));
    await tx.get(c(d, 'memberNames', key));
    tx.set(c(d, 'memberNames', key), { uid, updatedAt: 1 });
    tx.set(c(d, 'members', uid), { uid, name: `名前${uid}`, gender: 'female', year: 'B2', position: 'センター', nameKey: key, updatedAt: 1 });
    tx.set(c(d, 'memberState', uid), { rsvps: [], checkins: {}, teamPicks: {}, updatedAt: 1 });
    tx.update(dir, { memberCount: increment(1), updatedAt: 1 });
    tx.set(doc(d, 'users', uid), { communities: arrayUnion(CID), updatedAt: 1 }, { merge: true });
  });
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-do-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => env?.cleanup());

test('コミュニティ作成と公開ディレクトリ', async () => {
  await env.clearFirestore();
  await assertSucceeds(createCommunity('alice'));
  // 未ログインでも ID の存在確認はできる（パスワード類は含まない）
  const snap = await assertSucceeds(getDoc(doc(db(null), 'communityDirectory', CID)));
  if ('passwordHash' in snap.data()) throw new Error('directory にハッシュがある');
  // 一覧取得は不可
  await assertFails(getDocs(collection(db(null), 'communityDirectory')));
  // 既存 ID を別人が作り直すことはできない
  await assertFails(setDoc(doc(db('mallory'), 'communityDirectory', CID), { name: 'x', createdBy: 'mallory', memberCount: 1, updatedAt: 1 }));
  // パスワードハッシュは誰も読めない
  await assertFails(getDoc(c(db('alice'), 'admin', 'secret')));
});

test('参加・名前重複・共有状態の権限', async () => {
  await env.clearFirestore();
  await createCommunity('alice');
  // 非メンバーは読めない
  await assertFails(getDoc(c(db('bob'), 'appState', 'schedules')));
  await assertSucceeds(join('bob'));
  await assertSucceeds(getDoc(c(db('bob'), 'appState', 'schedules')));
  // 同じ正規化名（同じキー）は別人が予約できない
  await assertFails(join('carol', 'key-bob'));
  // 一般メンバーは予定を書けない
  await assertFails(setDoc(c(db('bob'), 'appState', 'schedules'), { value: [{ id: 'x' }], version: 2, updatedAt: 1, updatedBy: 'bob' }));
  // 管理者は書ける（version は +1 のみ）
  await assertFails(setDoc(c(db('alice'), 'appState', 'schedules'), { value: [], version: 5, updatedAt: 1, updatedBy: 'alice' }));
  await assertSucceeds(setDoc(c(db('alice'), 'appState', 'schedules'), { value: [{ id: 'p' }], version: 2, updatedAt: 1, updatedBy: 'alice' }));
  // 備品の状態はメンバーも更新できる
  await assertSucceeds(setDoc(c(db('bob'), 'appState', 'gear-status'), { value: { g1: { holder: 'bob' } }, version: 2, updatedAt: 1, updatedBy: 'bob' }));
  // コミュニティ名は管理者だけ
  await assertFails(updateDoc(doc(db('bob'), 'communityDirectory', CID), { name: '乗っ取り', updatedAt: 2 }));
  await assertSucceeds(updateDoc(doc(db('alice'), 'communityDirectory', CID), { name: '新しい名前', updatedAt: 2 }));
  // 他人のメンバー情報・状態は書けない
  await assertFails(updateDoc(c(db('bob'), 'members', 'alice'), { name: 'x' }));
  await assertFails(setDoc(c(db('bob'), 'memberState', 'alice'), { rsvps: [], checkins: {}, teamPicks: {}, updatedAt: 1 }));
  // ドラフトは管理者のみ
  await assertFails(getDoc(c(db('bob'), 'drafts', '2026-12-10')));
  await assertSucceeds(setDoc(c(db('alice'), 'drafts', '2026-12-10'), { value: {}, version: 1 }));
});

test('管理者になる・やめる・最後の管理者の保護', async () => {
  await env.clearFirestore();
  await createCommunity('alice');
  await join('bob');
  const become = (uid, pw) => {
    const d = db(uid);
    const b = writeBatch(d);
    b.set(c(d, 'adminClaims', uid), { proof: hash(pw), at: 1 });
    b.update(c(d, 'admin', 'config'), { adminUids: arrayUnion(uid), updatedAt: 1 });
    return b.commit();
  };
  // 誤ったパスワードでは管理者になれない
  await assertFails(become('bob', 'wrong'));
  // 証明なしで自分を追加することもできない
  await assertFails(updateDoc(c(db('bob'), 'admin', 'config'), { adminUids: arrayUnion('bob'), updatedAt: 1 }));
  // 管理者が 1 人のときはパスワード変更不可
  await assertFails(setDoc(c(db('alice'), 'admin', 'secret'), { passwordHash: hash('NewPassword1'), updatedAt: 1 }));
  // 管理者が 1 人のときはやめられない
  await assertFails(updateDoc(c(db('alice'), 'admin', 'config'), { adminUids: arrayRemove('alice'), updatedAt: 1 }));
  // 正しいパスワードなら管理者になれる
  await assertSucceeds(become('bob', PW));
  // 2 人いればパスワード変更可
  await assertSucceeds(setDoc(c(db('bob'), 'admin', 'secret'), { passwordHash: hash('NewPassword1'), updatedAt: 1 }));
  // 他の管理者を外すことはできない
  await assertFails(updateDoc(c(db('bob'), 'admin', 'config'), { adminUids: arrayRemove('alice'), updatedAt: 1 }));
  // 2 人いれば自分はやめられる
  await assertSucceeds(updateDoc(c(db('alice'), 'admin', 'config'), { adminUids: arrayRemove('alice'), updatedAt: 1 }));
  // 最後の 1 人になった bob はやめられない
  await assertFails(updateDoc(c(db('bob'), 'admin', 'config'), { adminUids: arrayRemove('bob'), updatedAt: 1 }));
  // 管理者設定は削除できない
  await assertFails(deleteDoc(c(db('bob'), 'admin', 'config')));
  // 管理者のままではメンバー離脱できない
  await assertFails(deleteDoc(c(db('bob'), 'members', 'bob')));
});

test('問い合わせと評価', async () => {
  await env.clearFirestore();
  await createCommunity('alice');
  await join('bob');
  await assertSucceeds(setDoc(c(db('bob'), 'inquiries', 'q1'), { body: '質問です', createdAt: 1 }));
  await assertFails(setDoc(c(db('bob'), 'inquiries', 'q2'), { body: '質問', createdAt: 1, uid: 'bob' }));
  await assertFails(getDocs(collection(db('bob'), 'communities', CID, 'inquiries')));
  await assertSucceeds(getDocs(collection(db('alice'), 'communities', CID, 'inquiries')));
  await assertFails(deleteDoc(c(db('bob'), 'inquiries', 'q1')));
  await assertSucceeds(deleteDoc(c(db('alice'), 'inquiries', 'q1')));
  await assertSucceeds(setDoc(c(db('bob'), 'ratings', 'r1'), { bucket: '2026-11', score: 4, comment: '', gender: 'female', year: 'B2', createdAt: 1 }));
  await assertFails(setDoc(c(db('bob'), 'ratings', 'r2'), { bucket: '2026-11', score: 9, comment: '', gender: 'female', year: 'B2', createdAt: 1 }));
  await assertFails(getDocs(collection(db('bob'), 'communities', CID, 'ratings')));
  await assertSucceeds(setDoc(c(db('bob'), 'surveyStatus', 'bob'), { buckets: ['2026-11'], updatedAt: 1 }));
  await assertFails(getDoc(c(db('alice'), 'surveyStatus', 'bob')));
});

test('一般メンバーの離脱', async () => {
  await env.clearFirestore();
  await createCommunity('alice');
  await join('bob');
  const d = db('bob');
  const b = writeBatch(d);
  b.delete(c(d, 'members', 'bob'));
  b.delete(c(d, 'memberNames', 'key-bob'));
  b.delete(c(d, 'memberState', 'bob'));
  b.update(doc(d, 'communityDirectory', CID), { memberCount: increment(-1), updatedAt: 2 });
  await assertSucceeds(b.commit());
});
