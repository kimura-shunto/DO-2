import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { Modal } from '../ui/dialogs';
import { bucketLabel, surveyBucket } from '../lib/survey';
import { YEARS, type Rating } from '../lib/types';

/** 2 か月に 1 回だけ表示する運営評価。回答・× のどちらでもその期間は再表示しない */
export function SurveyPrompt() {
  const app = useApp();
  const bucket = surveyBucket(app.today);
  const [show, setShow] = useState(false);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      app.backend
        .surveyDone()
        .then((done) => alive && !done.includes(bucket) && setShow(true))
        .catch(() => { /* 取得できないときは表示しない */ });
    }, 1500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.backend, bucket]);

  if (!show) return null;
  const dismiss = () => {
    setShow(false);
    app.backend.markSurvey(bucket).catch(() => undefined);
  };
  const submit = async () => {
    if (!score) return;
    setShow(false);
    await app.run(async () => {
      await app.backend.submitRating({ bucket, score, comment: comment.trim().slice(0, 500), gender: app.me.gender, year: app.me.year });
      await app.backend.markSurvey(bucket);
    }, '回答ありがとうございました');
  };
  return (
    <Modal title={`運営評価（${bucketLabel(bucket)}）`} onClose={dismiss}>
      <p>サークル運営の満足度を教えてください。回答は匿名で集計され、個人は特定されません。</p>
      <div className="stars" role="radiogroup" aria-label="満足度">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={score === n} className={n <= score ? 'on' : ''} onClick={() => setScore(n)} aria-label={`${n}`}>★</button>
        ))}
      </div>
      <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="ひとこと（任意）" maxLength={500} aria-label="コメント" />
      <div className="row-end">
        <button className="btn" onClick={dismiss}>今回は答えない</button>
        <button className="btn primary" disabled={!score} onClick={submit}>送信</button>
      </div>
      <p className="muted small">この評価は 2 か月に 1 回だけ表示されます。</p>
    </Modal>
  );
}

/** 管理者向け: 個人を特定できない集計のみ */
export function RatingsPage() {
  const app = useApp();
  const [list, setList] = useState<Rating[] | null>(null);
  useEffect(() => {
    if (!app.isAdmin) return;
    app.run(async () => setList(await app.backend.listRatings()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.isAdmin, app.backend]);
  if (!app.isAdmin) return <p className="muted">管理者のみ閲覧できます。</p>;
  if (!list) return <p className="muted">読み込み中…</p>;

  const avg = (rs: Rating[]) => (rs.length ? (rs.reduce((s, r) => s + r.score, 0) / rs.length).toFixed(2) : '—');
  const buckets = [...new Set(list.map((r) => r.bucket))].sort().reverse();
  // 少人数の区分は個人が推測できるため 3 件未満は伏せる
  const cell = (rs: Rating[]) => (rs.length >= 3 ? `${avg(rs)}（${rs.length}件）` : rs.length ? '3件未満' : '—');
  const comments = list.filter((r) => r.comment).map((r) => r.comment).sort((a, b) => a.localeCompare(b, 'ja'));

  return (
    <div className="stack">
      <div className="stat-cards two">
        <div className="stat"><div className="stat-value"><b>{list.length}</b><small>件</small></div><div className="stat-label">回答数</div></div>
        <div className="stat"><div className="stat-value"><b>{avg(list)}</b><small>/5</small></div><div className="stat-label">平均</div></div>
      </div>
      <section className="card">
        <h2 className="h3">期間別</h2>
        <table className="simple-table">
          <thead><tr><th>期間</th><th>平均</th><th>男子</th><th>女子</th></tr></thead>
          <tbody>
            {buckets.map((b) => {
              const rs = list.filter((r) => r.bucket === b);
              return (
                <tr key={b}>
                  <td>{bucketLabel(b)}</td>
                  <td>{avg(rs)}（{rs.length}）</td>
                  <td>{cell(rs.filter((r) => r.gender === 'male'))}</td>
                  <td>{cell(rs.filter((r) => r.gender === 'female'))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="card">
        <h2 className="h3">学年別</h2>
        <table className="simple-table">
          <thead><tr><th>学年</th><th>平均</th></tr></thead>
          <tbody>
            {YEARS.map((y) => <tr key={y}><td>{y}</td><td>{cell(list.filter((r) => r.year === y))}</td></tr>)}
          </tbody>
        </table>
        <p className="muted small">個人を特定できないよう、3 件未満の区分は表示しません。</p>
      </section>
      {comments.length > 0 && (
        <section className="card">
          <h2 className="h3">コメント（匿名・順不同）</h2>
          <ul className="comments">{comments.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
