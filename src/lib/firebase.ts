import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore } from 'firebase/firestore';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

export function fb(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  if (!firebaseConfigured) throw new Error('Firebase が設定されていません');
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    try {
      db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch {
      // IndexedDB が使えないブラウザ（プライベートモード等）ではメモリキャッシュ
      db = initializeFirestore(app, {});
    }
    // ローカル検証用（npm run dev:emulator）。本番ビルドでは使わない
    if (env.VITE_FIREBASE_EMULATOR === 'true') {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
  }
  return { app: app!, auth: auth!, db: db! };
}

/** Firebase のエラーを日本語に */
export function jaError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': 'メールアドレスの形式が正しくありません',
    'auth/email-already-in-use': 'このメールアドレスは既に登録されています。ログインしてください',
    'auth/weak-password': 'PIN またはパスワードは 6 文字以上にしてください',
    'auth/invalid-credential': 'メールアドレスまたは PIN が違います',
    'auth/wrong-password': 'メールアドレスまたは PIN が違います',
    'auth/user-not-found': 'メールアドレスまたは PIN が違います',
    'auth/too-many-requests': '試行回数が多すぎます。しばらく待ってからお試しください',
    'auth/network-request-failed': 'ネットワークに接続できません。通信環境を確認してください',
    'auth/requires-recent-login': '安全のため、もう一度ログインしてから操作してください',
    'permission-denied': '権限がないため操作できませんでした',
    unavailable: 'オフラインのため保存できませんでした。通信が戻ってからもう一度お試しください',
    'failed-precondition': '他の端末と競合しました。再読み込みしてください',
    aborted: '他の端末と競合しました。もう一度操作してください',
  };
  if (map[code]) return map[code];
  if (e instanceof Error && /[ぁ-んァ-ン一-龥]/.test(e.message)) return e.message;
  return `エラーが発生しました${code ? `（${code}）` : ''}`;
}
