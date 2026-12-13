import { addMonths } from './date';
import type { CommunityData } from './types';

export interface MonthStat {
  key: string; // YYYY-MM
  label: string;
  mine: number;
  avg: number;
}

export interface HistorySummary {
  months: MonthStat[];
  seasons: MonthStat[];
  thisMonth: number;
  prevMonth: number;
  rate: number | null;
  prevRate: number | null;
  total: number;
  rank: number;
  memberCount: number;
}

const attended = (s?: string) => s === 'in' || s === 'out';

export function computeHistory(data: CommunityData, myUid: string, today: string): HistorySummary {
  const currentYm = today.slice(0, 7);
  const practiceDates = new Set(data.schedules.filter((s) => s.kind === 'practice' && s.date <= today).map((s) => s.date));
  const perMember: Record<string, Record<string, number>> = {};
  const totals: Record<string, number> = {};
  let earliest = currentYm;
  for (const m of data.members) {
    const st = data.memberStates[m.uid];
    perMember[m.uid] = {};
    totals[m.uid] = 0;
    if (!st) continue;
    for (const [date, rec] of Object.entries(st.checkins)) {
      if (!practiceDates.has(date) || !attended(rec.status)) continue;
      if (data.sessions[date]?.roster.removed.includes(m.uid)) continue;
      const k = date.slice(0, 7);
      perMember[m.uid][k] = (perMember[m.uid][k] ?? 0) + 1;
      totals[m.uid]++;
      if (k < earliest) earliest = k;
    }
  }
  for (const d of practiceDates) if (d.slice(0, 7) < earliest) earliest = d.slice(0, 7);
  // 最低 6 か月分は表示する
  const minStart = addMonths(currentYm, -5);
  if (earliest > minStart) earliest = minStart;

  const memberCount = Math.max(1, data.members.length);
  const months: MonthStat[] = [];
  for (let k = earliest; k <= currentYm; k = addMonths(k, 1)) {
    let sum = 0;
    for (const uid of Object.keys(perMember)) sum += perMember[uid][k] ?? 0;
    const [, mm] = k.split('-').map(Number);
    months.push({ key: k, label: mm === 1 ? `${k.slice(2, 4)}年1月` : `${mm}月`, mine: perMember[myUid]?.[k] ?? 0, avg: round1(sum / memberCount) });
  }

  const practicesIn = (k: string) => [...practiceDates].filter((d) => d.startsWith(k)).length;
  const thisMonth = perMember[myUid]?.[currentYm] ?? 0;
  const prevYm = addMonths(currentYm, -1);
  const prevMonth = perMember[myUid]?.[prevYm] ?? 0;
  const pc = practicesIn(currentYm);
  const pp = practicesIn(prevYm);
  const total = totals[myUid] ?? 0;
  const rank = 1 + Object.values(totals).filter((t) => t > total).length;

  return {
    months,
    seasons: toSeasons(months),
    thisMonth,
    prevMonth,
    rate: pc ? Math.round((thisMonth / pc) * 100) : null,
    prevRate: pp ? Math.round((prevMonth / pp) * 100) : null,
    total,
    rank,
    memberCount: data.members.length,
  };
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

const SEASON_NAMES = ['冬', '春', '夏', '秋'];
/** 春 3–5、夏 6–8、秋 9–11、冬 12–2（12 月はその年の冬） */
export function seasonOf(k: string): { key: string; label: string } {
  const [y, m] = k.split('-').map(Number);
  const idx = Math.floor((m % 12) / 3); // 12,1,2 -> 0
  const sy = m <= 2 ? y - 1 : y;
  return { key: `${sy}-${idx === 0 ? 4 : idx}`, label: `${String(sy).slice(2)}${SEASON_NAMES[idx]}` };
}

function toSeasons(months: MonthStat[]): MonthStat[] {
  const map = new Map<string, MonthStat>();
  for (const m of months) {
    const s = seasonOf(m.key);
    const cur = map.get(s.key) ?? { key: s.key, label: s.label, mine: 0, avg: 0 };
    cur.mine += m.mine;
    cur.avg = round1(cur.avg + m.avg);
    map.set(s.key, cur);
  }
  return [...map.values()].sort((a, b) => (a.key < b.key ? -1 : 1));
}
