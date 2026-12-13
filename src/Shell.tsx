import { useState } from 'react';
import { useApp, type Page } from './state';
import { Home } from './screens/Home';
import { Today } from './screens/Today';
import { History } from './screens/History';
import { NewsPage } from './screens/News';
import { GearPage } from './screens/Gear';
import { ManualPage } from './screens/Manual';
import { InquiryPage } from './screens/Inquiry';
import { RatingsPage, SurveyPrompt } from './screens/Ratings';
import { CommunityPage, CommunitySwitcher } from './screens/Community';
import { AdminPage } from './screens/Admin';
import { AccountPage } from './screens/Account';
import { DEMO_DATES, type DemoDate } from './lib/demo';
import { md, WEEKDAYS, weekday } from './lib/date';

const PAGE_TITLES: Record<Exclude<Page, null>, string> = {
  news: 'NEWS',
  gear: '備品',
  manual: '運営マニュアル',
  inquiry: '問い合わせ',
  ratings: '運営評価',
  community: 'コミュニティ',
  admin: '管理者',
  account: 'アカウント',
};

export function Shell({ switcherOpen, closeSwitcher, onLeft }: { switcherOpen: boolean; closeSwitcher: () => void; onLeft: () => void }) {
  const app = useApp();
  const [menu, setMenu] = useState(false);
  const { tab, page } = app;

  return (
    <div className="app">
      <header className="app-header">
        <button className="community-btn" onClick={app.openSwitcher} aria-label="コミュニティを切り替える">
          <img src="/basudo-icon.png" alt="" className="app-icon" width={32} height={32} />
          <span className="community-name">{app.data.name || '（名称未設定）'}</span>
          <span className="caret" aria-hidden>▾</span>
        </button>
        <div className="header-right">
          <span className={`sync-pill ${app.sync}`} title={app.syncMessage}>{app.syncMessage}</span>
          <button className="icon-btn menu-btn" aria-label="メニュー" aria-expanded={menu} onClick={() => setMenu(true)}>
            <span /><span /><span />
          </button>
        </div>
      </header>

      {app.demoDate && (
        <div className="demo-bar">
          <span>デモの日付</span>
          {DEMO_DATES.map((d: DemoDate) => (
            <button key={d} className={`chip ${app.demoDate === d ? 'on' : ''}`} onClick={() => app.setDemoDate(d)}>
              {md(d)}（{WEEKDAYS[weekday(d)]}）{d === '2026-12-10' ? '練習あり' : '練習なし'}
            </button>
          ))}
        </div>
      )}

      <main className="app-main">
        {page ? (
          <section className="page">
            <div className="page-head">
              <button className="back-btn" onClick={() => app.openPage(null)}>‹ 戻る</button>
              <h1>{PAGE_TITLES[page]}</h1>
            </div>
            {page === 'news' && <NewsPage />}
            {page === 'gear' && <GearPage />}
            {page === 'manual' && <ManualPage />}
            {page === 'inquiry' && <InquiryPage />}
            {page === 'ratings' && <RatingsPage />}
            {page === 'community' && <CommunityPage onLeft={onLeft} />}
            {page === 'admin' && <AdminPage />}
            {page === 'account' && <AccountPage onLeft={onLeft} />}
          </section>
        ) : tab === 'top' ? (
          <Home />
        ) : tab === 'today' ? (
          <Today />
        ) : (
          <History />
        )}
      </main>

      <nav className="bottom-nav" aria-label="メイン">
        {(
          [
            ['top', 'TOP', '🏠'],
            ['today', 'TODAY', '🏀'],
            ['history', 'HISTORY', '📈'],
          ] as const
        ).map(([key, label, icon]) => (
          <button key={key} className={tab === key && !page ? 'active' : ''} aria-current={tab === key && !page ? 'page' : undefined} onClick={() => app.setTab(key)}>
            <span className="nav-icon" aria-hidden>{icon}</span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {menu && <Menu close={() => setMenu(false)} />}
      {switcherOpen && <CommunitySwitcher close={closeSwitcher} />}
      <SurveyPrompt />
    </div>
  );
}

function Menu({ close }: { close: () => void }) {
  const app = useApp();
  const go = (p: Page) => {
    app.openPage(p);
    close();
  };
  const items: [Page, string, string][] = [
    ['news', '📰', 'NEWS（お知らせ）'],
    ['manual', '📘', 'MANUAL（運営マニュアル）'],
    ['gear', '🎒', '備品'],
    ['inquiry', '✉️', app.isAdmin ? '問い合わせ（一覧）' : '問い合わせ'],
    ['community', '👥', 'コミュニティ（ID・切り替え）'],
    ['admin', '🔑', app.isAdmin ? '管理者（設定）' : '管理者になる'],
    ['account', '👤', 'アカウント'],
  ];
  if (app.isAdmin) items.splice(4, 0, ['ratings', '⭐', '運営評価（集計）']);
  return (
    <div className="drawer-backdrop" onClick={close}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="メニュー">
        <div className="drawer-head">
          <div>
            <div className="drawer-name">{app.me.name}</div>
            <div className="muted small">{app.isAdmin ? '管理者' : '一般メンバー'} ・ ID {app.data.id}</div>
          </div>
          <button className="icon-btn" aria-label="閉じる" onClick={close}>×</button>
        </div>
        <ul className="drawer-list">
          {items.map(([p, icon, label]) => (
            <li key={p}>
              <button onClick={() => go(p)}>
                <span aria-hidden>{icon}</span>
                {label}
              </button>
            </li>
          ))}
        </ul>
        {!app.firebaseReady && (
          <p className="drawer-note">クラウド未設定: Firebase の環境変数（VITE_FIREBASE_*）がないため、デモモードだけで動いています。</p>
        )}
      </aside>
    </div>
  );
}
