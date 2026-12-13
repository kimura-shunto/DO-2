import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AppCtx, type AppCtxValue, type Page, type SyncState, type Tab } from './state';
import { DialogProvider, useDialogs } from './ui/dialogs';
import { DemoBackend, DEMO_ID, DEMO_NOW_TIME, type DemoDate } from './lib/demo';
import { CloudBackend, isMember, myCommunities, type DirectoryEntry } from './lib/cloud';
import { fb, firebaseConfigured, jaError } from './lib/firebase';
import { ConflictError, type Backend } from './lib/backend';
import { tokyoDate, tokyoTime } from './lib/date';
import type { CommunityData } from './lib/types';
import { Shell } from './Shell';
import { Welcome } from './screens/Welcome';

const LAST_KEY = 'do-current-community';
const readLast = () => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};
const writeLast = (v: string) => {
  try {
    localStorage.setItem(LAST_KEY, v);
  } catch {
    /* noop */
  }
};

export default function App() {
  return (
    <DialogProvider>
      <Root />
    </DialogProvider>
  );
}

function Root() {
  const { toast } = useDialogs();
  const [user, setUser] = useState<User | null | undefined>(firebaseConfigured ? undefined : null);
  const [selection, setSelection] = useState<string | null>(() => readLast() ?? (firebaseConfigured ? null : 'demo'));
  const [backend, setBackend] = useState<Backend | null>(null);
  const [checking, setChecking] = useState(false);
  const [communities, setCommunities] = useState<DirectoryEntry[]>([]);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    if (!firebaseConfigured) return;
    try {
      return onAuthStateChanged(fb().auth, (u) => setUser(u));
    } catch (e) {
      toast(jaError(e), 'error');
      setUser(null);
    }
  }, [toast]);

  const refreshCommunities = useCallback(async () => {
    if (!user) return setCommunities([]);
    try {
      setCommunities(await myCommunities(user.uid));
    } catch {
      /* オフライン時は前回の一覧のまま */
    }
  }, [user]);
  useEffect(() => {
    refreshCommunities();
  }, [refreshCommunities]);

  // 選択中のコミュニティに応じてバックエンドを切り替える
  useEffect(() => {
    let cancelled = false;
    if (selection === 'demo' || (!firebaseConfigured && selection)) {
      setBackend((b) => (b?.mode === 'demo' ? b : new DemoBackend()));
      return;
    }
    if (user === undefined) return;
    if (!user || !selection) {
      setBackend(null);
      return;
    }
    setChecking(true);
    isMember(selection, user.uid)
      .then((ok) => {
        if (cancelled) return;
        setBackend(ok ? new CloudBackend(selection, user.uid) : null);
        if (!ok) setSelection(null);
      })
      .catch((e) => {
        if (cancelled) return;
        toast(jaError(e), 'error');
        setBackend(null);
      })
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, [selection, user, toast]);

  const switchCommunity = useCallback((id: string) => {
    writeLast(id);
    setSelection(id);
    refreshCommunities();
  }, [refreshCommunities]);

  if (user === undefined || checking) return <Splash text="読み込み中…" />;
  if (!backend) {
    return <Welcome user={user} communities={communities} onEnter={switchCommunity} />;
  }
  return (
    <Main
      key={`${backend.mode}:${backend.communityId}`}
      backend={backend}
      user={user}
      online={online}
      communities={communities}
      switchCommunity={switchCommunity}
      onLeft={() => {
        writeLast('');
        setSelection(null);
        setBackend(null);
        refreshCommunities();
      }}
    />
  );
}

function Splash({ text }: { text: string }) {
  return (
    <div className="splash">
      <img src="/basudo-icon.png" alt="" width={72} height={72} />
      <p>{text}</p>
    </div>
  );
}

function Main(props: {
  backend: Backend;
  user: User | null;
  online: boolean;
  communities: DirectoryEntry[];
  switchCommunity: (id: string) => void;
  onLeft: () => void;
}) {
  const { backend, user, online } = props;
  const { toast } = useDialogs();
  const [data, setData] = useState<CommunityData | null>(null);
  const [error, setError] = useState<string>('');
  const [pending, setPending] = useState(0);
  const [tab, setTab] = useState<Tab>('top');
  const [page, setPage] = useState<Page>(null);
  const [demoDate, setDemoDate] = useState<DemoDate>('2026-12-10');
  const [switcher, setSwitcher] = useState(false);
  const [, setTick] = useState(0);
  const firstData = useRef(true);

  useEffect(() => {
    const unsub = backend.subscribe(
      (d) => {
        setData(d);
        setError('');
        firstData.current = false;
      },
      (e) => setError(jaError(e)),
    );
    return unsub;
  }, [backend]);

  // 本番は 1 分ごとに現在時刻を更新（チェックイン可能時間の判定）
  useEffect(() => {
    if (backend.mode === 'demo') return;
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, [backend.mode]);

  const run = useCallback(
    async (fn: () => Promise<unknown>, okMessage?: string) => {
      setPending((p) => p + 1);
      try {
        await fn();
        if (okMessage) toast(okMessage, 'ok');
        return true;
      } catch (e) {
        if (e instanceof ConflictError) toast(e.message, 'error');
        else toast(jaError(e), 'error');
        return false;
      } finally {
        setPending((p) => p - 1);
      }
    },
    [toast],
  );

  const sync: SyncState = backend.mode === 'demo' ? 'demo' : !online ? 'offline' : error ? 'error' : pending > 0 || !data ? 'syncing' : 'synced';
  const syncMessage =
    sync === 'demo' ? 'デモモード' : sync === 'offline' ? 'オフライン' : sync === 'error' ? '同期エラー' : sync === 'syncing' ? 'クラウド同期中' : 'クラウド対応';

  const me = data?.members.find((m) => m.uid === backend.myUid);

  const value = useMemo<AppCtxValue | null>(() => {
    if (!data || !me) return null;
    return {
      backend,
      data,
      me,
      isAdmin: data.adminUids.includes(backend.myUid),
      today: backend.mode === 'demo' ? demoDate : tokyoDate(),
      nowTime: () => (backend.mode === 'demo' ? DEMO_NOW_TIME : tokyoTime()),
      demoDate: backend.mode === 'demo' ? demoDate : null,
      setDemoDate,
      sync,
      syncMessage,
      run,
      tab,
      setTab: (t) => {
        setTab(t);
        setPage(null);
        window.scrollTo({ top: 0 });
      },
      page,
      openPage: (p) => {
        setPage(p);
        window.scrollTo({ top: 0 });
      },
      account: user ? { uid: user.uid, email: user.email } : null,
      communities: props.communities,
      switchCommunity: props.switchCommunity,
      openSwitcher: () => setSwitcher(true),
      firebaseReady: firebaseConfigured,
    };
  }, [data, me, backend, demoDate, sync, syncMessage, run, tab, page, user, props.communities, props.switchCommunity]);

  if (!data) {
    return error ? (
      <ErrorScreen message={error} />
    ) : (
      <Splash text={backend.mode === 'demo' ? 'デモを準備中…' : 'クラウドから読み込み中…'} />
    );
  }
  if (!me || !value) {
    // 別端末で離脱した等
    return <ErrorScreen message="このコミュニティのメンバー情報が見つかりません。" action={{ label: 'コミュニティを選び直す', onClick: props.onLeft }} />;
  }
  return (
    <AppCtx.Provider value={value}>
      <Shell switcherOpen={switcher} closeSwitcher={() => setSwitcher(false)} onLeft={props.onLeft} />
    </AppCtx.Provider>
  );
}

export function ErrorScreen({ message, action }: { message: string; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="splash error-screen">
      <img src="/basudo-icon.png" alt="" width={64} height={64} />
      <h1>読み込めませんでした</h1>
      <p>{message}</p>
      <p className="muted">通信環境を確認して、再読み込みしてください。</p>
      <div className="row-center">
        <button className="btn primary" onClick={() => location.reload()}>再読み込み</button>
        {action && <button className="btn" onClick={action.onClick}>{action.label}</button>}
      </div>
    </div>
  );
}

export { DEMO_ID };
