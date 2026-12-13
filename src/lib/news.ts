import { addMonths, md, tokyoDate } from './date';
import { uid } from './crypto';
import type { NewsItem } from './types';

export const NEWS_PAGE = 10;

/** 3 か月より前のニュースを取り除き、新しい順に並べる */
export function pruneNews(list: NewsItem[], now = Date.now()): NewsItem[] {
  const cutoff = addMonths(tokyoDate(new Date(now)).slice(0, 7), -3) + tokyoDate(new Date(now)).slice(7);
  return list
    .filter((n) => tokyoDate(new Date(n.createdAt)) >= cutoff)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function joinDates(dates: string[]): string {
  return [...new Set(dates)].sort().map(md).join('、');
}

export function scheduleNews(kind: 'added' | 'changed' | 'deleted', dates: string[], author: string): NewsItem {
  const verb = kind === 'added' ? '追加されました' : kind === 'changed' ? '変更されました' : '中止になりました';
  const text = `${joinDates(dates)}の予定が${verb}。`;
  return {
    id: uid('n'),
    title: text,
    body: text,
    dates: [...new Set(dates)].sort(),
    source: 'auto',
    author,
    createdAt: Date.now(),
  };
}
