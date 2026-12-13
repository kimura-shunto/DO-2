const TZ = 'Asia/Tokyo';
const dFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const tFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** 日本時間の YYYY-MM-DD */
export function tokyoDate(d: Date = new Date()): string {
  return dFmt.format(d);
}
/** 日本時間の HH:mm */
export function tokyoTime(d: Date = new Date()): string {
  return tFmt.format(d);
}

export function parseYmd(s: string): { y: number; m: number; d: number } {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}
export function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
export function ym(y: number, m: number): string {
  return `${y}-${String(m).padStart(2, '0')}`;
}
export function addMonths(ymStr: string, delta: number): string {
  const [y, m] = ymStr.split('-').map(Number);
  const idx = y * 12 + (m - 1) + delta;
  return ym(Math.floor(idx / 12), (idx % 12) + 1);
}
export function addDays(date: string, delta: number): string {
  const { y, m, d } = parseYmd(date);
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export function weekday(date: string): number {
  const { y, m, d } = parseYmd(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
/** 月表示用の 6 週 × 7 日（日曜始まり） */
export function monthGrid(ymStr: string): string[] {
  const [y, m] = ymStr.split('-').map(Number);
  const first = ymd(y, m, 1);
  const start = addDays(first, -weekday(first));
  const cells: string[] = [];
  for (let i = 0; i < 42; i++) cells.push(addDays(start, i));
  // 最終週がすべて翌月なら 5 週にする
  if (cells[35].slice(0, 7) !== ymStr) return cells.slice(0, 35);
  return cells;
}
/** 11/2 形式 */
export function md(date: string): string {
  const { m, d } = parseYmd(date);
  return `${m}/${d}`;
}
export function mdw(date: string): string {
  return `${md(date)}（${WEEKDAYS[weekday(date)]}）`;
}
export function formatDateTime(ts: number): string {
  const d = new Date(ts);
  return `${tokyoDate(d).replace(/-/g, '/')} ${tokyoTime(d)}`;
}
export function monthLabel(ymStr: string): string {
  const [y, m] = ymStr.split('-').map(Number);
  return `${y}年${m}月`;
}
export function cmpTime(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
