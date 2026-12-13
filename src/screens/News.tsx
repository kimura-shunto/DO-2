import { useState } from 'react';
import { useApp } from '../state';
import { Modal, useDialogs } from '../ui/dialogs';
import { formatDateTime, md } from '../lib/date';
import { NEWS_PAGE, pruneNews } from '../lib/news';
import { uid } from '../lib/crypto';
import type { NewsItem } from '../lib/types';

export function NewsList({ news, limit, onAll }: { news: NewsItem[]; limit?: number; onAll?: () => void }) {
  const [open, setOpen] = useState<NewsItem | null>(null);
  const shown = limit ? news.slice(0, limit) : news;
  if (!news.length) return <p className="muted">お知らせはまだありません。</p>;
  return (
    <>
      <ul className="news-list">
        {shown.map((n) => (
          <li key={n.id}>
            <button className="news-row" onClick={() => setOpen(n)}>
              <span className="news-title">{n.title}</span>
              <span className="news-meta">
                <span>{formatDateTime(n.createdAt).slice(0, 10)}</span>
                <span className={`src ${n.source}`}>{n.source === 'auto' ? '自動' : n.author || '管理者'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {limit && news.length > limit && onAll && (
        <button className="all-bar" onClick={onAll}>すべて見る（全{news.length}件）</button>
      )}
      {open && <NewsDetail item={open} close={() => setOpen(null)} />}
    </>
  );
}

function NewsDetail({ item, close }: { item: NewsItem; close: () => void }) {
  const app = useApp();
  const { confirm } = useDialogs();
  const remove = async () => {
    if (!(await confirm(`お知らせ「${item.title}」を本当に削除しますか？`))) return;
    const ok = await app.run(() => app.backend.updateShared({ news: (n) => n.filter((x) => x.id !== item.id) }), '削除しました');
    if (ok) close();
  };
  return (
    <Modal title="お知らせ" onClose={close}>
      <h3 className="news-detail-title">{item.title}</h3>
      <p className="muted small">{formatDateTime(item.createdAt)} ・ {item.source === 'auto' ? '自動（予定の変更）' : `発信: ${item.author || '管理者'}`}</p>
      {item.dates.length > 0 && (
        <p className="target-dates">対象日: {item.dates.map((d) => <span key={d} className="chip on">{md(d)}</span>)}</p>
      )}
      <p className="pre">{item.body}</p>
      {app.isAdmin && (
        <div className="row-end">
          <button className="btn danger-outline" onClick={remove}>このお知らせを削除</button>
        </div>
      )}
    </Modal>
  );
}

export function NewsPage() {
  const app = useApp();
  const [showAll, setShowAll] = useState(false);
  const [composer, setComposer] = useState(false);
  const news = pruneNews(app.data.news);
  return (
    <div className="stack">
      {app.isAdmin && (
        <button className="btn primary block" onClick={() => setComposer(true)}>＋ お知らせを投稿</button>
      )}
      <section className="card">
        <NewsList news={news} limit={showAll ? undefined : NEWS_PAGE} onAll={() => setShowAll(true)} />
        <p className="muted small">新しい順に表示しています。3 か月より前のお知らせは自動で整理されます。</p>
      </section>
      {composer && <Composer close={() => setComposer(false)} />}
    </div>
  );
}

function Composer({ close }: { close: () => void }) {
  const app = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [date, setDate] = useState('');
  const [err, setErr] = useState('');
  const post = async () => {
    if (!title.trim() || !body.trim()) return setErr('タイトルと本文を入力してください');
    const item: NewsItem = { id: uid('n'), title: title.trim(), body: body.trim(), dates: date ? [date] : [], source: 'admin', author: app.me.name, createdAt: Date.now() };
    const ok = await app.run(() => app.backend.updateShared({ news: (n) => pruneNews([item, ...n]) }), '投稿しました');
    if (ok) close();
  };
  return (
    <Modal title="お知らせを投稿" onClose={close}>
      <div className="form">
        <label>タイトル<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} /></label>
        <label>本文<textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={2000} /></label>
        <label>対象日（任意）<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      </div>
      {err && <p className="error">{err}</p>}
      <div className="row-end">
        <button className="btn" onClick={close}>キャンセル</button>
        <button className="btn primary" onClick={post}>投稿</button>
      </div>
    </Modal>
  );
}
