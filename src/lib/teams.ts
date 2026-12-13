import type { Court, CourtGender, Gender, MatchRow, Team, TeamSettings } from './types';

export interface Player {
  id: string;
  gender: Gender;
  position?: string;
  name: string;
}

export const MAX_ROWS = 12;

/** 人数から初期のチーム数・コート数を計算（1 チーム 6–8 人程度） */
export function autoCounts(n: number): { teams: number; courts: number } {
  if (n < 2) return { teams: n > 0 ? 1 : 0, courts: 0 };
  let teams = Math.max(2, Math.round(n / 7));
  if (teams > 2 && teams % 2 === 1 && n / (teams + 1) >= 5) teams += 1;
  const courts = Math.max(1, Math.min(2, Math.floor(teams / 2)));
  return { teams, courts };
}

export function defaultSettings(players: Player[]): TeamSettings {
  const males = players.filter((p) => p.gender === 'male').length;
  const females = players.length - males;
  const all = autoCounts(players.length);
  const m = autoCounts(males);
  const f = autoCounts(females);
  const separateOk = f.teams >= 2 && m.teams >= 2;
  return {
    mode: 'mixed',
    focus: 'male',
    mixed: all,
    male: separateOk ? { teams: m.teams, courts: 1 } : m,
    female: separateOk ? { teams: f.teams, courts: 1 } : f,
  };
}

const POS_ORDER: Record<string, number> = { センター: 0, フォワード: 1, ガード: 2, その他: 3 };

/** ポジションと性別を均等にするスネーク順の振り分け */
function snake(players: Player[], teamCount: number, seed: number): string[][] {
  const out: string[][] = Array.from({ length: teamCount }, () => []);
  const rnd = mulberry32(seed);
  const shuffled = [...players]
    .map((p) => ({ p, r: rnd() }))
    .sort((a, b) => (POS_ORDER[a.p.position ?? 'その他'] ?? 3) - (POS_ORDER[b.p.position ?? 'その他'] ?? 3) || a.r - b.r)
    .map((x) => x.p);
  shuffled.forEach((p, i) => {
    const round = Math.floor(i / teamCount);
    const idx = i % teamCount;
    out[round % 2 === 0 ? idx : teamCount - 1 - idx].push(p.id);
  });
  return out;
}

export function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SplitResult {
  teams: Team[];
  fellBack: boolean;
}

/** チーム分け。別モードで女子が 2 チーム未満なら混合にフォールバック */
export function splitTeams(players: Player[], s: TeamSettings, seed = Date.now()): SplitResult {
  const males = players.filter((p) => p.gender === 'male');
  const females = players.filter((p) => p.gender === 'female');
  if (s.mode === 'separate' && s.female.teams >= 2 && females.length >= 2 && s.male.teams >= 1 && males.length >= 1) {
    const mt = Math.min(s.male.teams, males.length);
    const ft = Math.min(s.female.teams, females.length);
    const m = snake(males, mt, seed).map((members, i): Team => ({ no: i + 1, gender: 'male', members }));
    const f = snake(females, ft, seed + 1).map((members, i): Team => ({ no: mt + i + 1, gender: 'female', members }));
    return { teams: [...m, ...f], fellBack: false };
  }
  const count = Math.max(1, Math.min(s.mixed.teams, players.length));
  // 男女それぞれをスネークで配ってから合体させ、男女比をそろえる
  const mGroups = snake(males, count, seed);
  const fGroups = snake(females, count, seed + 7);
  // 女子は人数の少ないチームから入れる
  const order = mGroups.map((g, i) => ({ i, n: g.length })).sort((a, b) => a.n - b.n).map((x) => x.i);
  const teams: Team[] = mGroups.map((g, i) => ({ no: i + 1, gender: 'mixed', members: [...g] }));
  fGroups.forEach((g, k) => teams[order[k]].members.push(...g));
  return { teams, fellBack: s.mode === 'separate' };
}

/**
 * 総当たりのラウンドを作る（サークル法）。
 * 並びを [1,3,5,…,6,4,2] にすると 1 ラウンド目が 1vs2, 3vs4… の隣接ペアになる。
 */
export function roundRobin(nos: number[]): [number, number][][] {
  if (nos.length < 2) return [];
  const list = [...nos];
  if (list.length % 2 === 1) list.push(0); // 0 = 休み
  const odds = list.filter((_, i) => i % 2 === 0);
  const evens = list.filter((_, i) => i % 2 === 1).reverse();
  let arr = [...odds, ...evens];
  const n = arr.length;
  const rounds: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      if (a && b) pairs.push(a < b ? [a, b] : [b, a]);
    }
    pairs.sort((x, y) => x[0] - y[0]);
    rounds.push(pairs);
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  return rounds;
}

function stream(nos: number[], rowsHint: number): [number, number][] {
  const rounds = roundRobin(nos);
  const out: [number, number][] = [];
  if (!rounds.length) return out;
  for (let k = 0; out.length < rowsHint * 4 && k < 8; k++) rounds.forEach((r) => out.push(...r));
  return out;
}

/** 対戦表の自動生成。1 行 = 1 試合（その時間帯の全コート） */
export function generateMatches(teams: Team[], s: TeamSettings): MatchRow[] {
  const male = teams.filter((t) => t.gender === 'male').map((t) => t.no);
  const female = teams.filter((t) => t.gender === 'female').map((t) => t.no);
  const separate = male.length >= 1 && female.length >= 2;
  const rows: MatchRow[] = [];
  if (!separate) {
    const nos = teams.map((t) => t.no);
    const courts = Math.max(1, s.mode === 'mixed' ? s.mixed.courts : s.mixed.courts || s.male.courts + s.female.courts);
    const pairsAll = roundRobin(nos).flat();
    const total = Math.min(MAX_ROWS, Math.max(1, Math.ceil(pairsAll.length / courts)));
    const st = stream(nos, total);
    for (let r = 0; r < total; r++) {
      const courtsRow: Court[] = [];
      const used = new Set<number>();
      // 同じ時間帯に同じチームが 2 コートに出ないように選ぶ
      for (let i = 0; i < st.length && courtsRow.length < courts; i++) {
        const [a, b] = st[i];
        if (used.has(a) || used.has(b)) continue;
        used.add(a).add(b);
        courtsRow.push({ a, b, gender: genderOf(teams, a, b) });
        st.splice(i, 1);
        i--;
      }
      if (courtsRow.length) rows.push({ courts: courtsRow, done: false });
    }
    return rows;
  }
  // 男女別: チーム数の比率でコートを割り当てる
  const totalCourts = Math.max(2, s.male.courts + s.female.courts);
  let fc = Math.max(1, Math.round((totalCourts * female.length) / (male.length + female.length)));
  let mc = totalCourts - fc;
  if (male.length < 2) {
    fc = totalCourts;
    mc = 0;
  } else if (mc < 1) {
    mc = 1;
    fc = totalCourts - 1;
  }
  mc = Math.min(mc, Math.floor(male.length / 2));
  fc = Math.min(fc, Math.floor(female.length / 2));
  const mPairs = roundRobin(male).flat().length;
  const fPairs = roundRobin(female).flat().length;
  const total = Math.min(MAX_ROWS, Math.max(mc ? Math.ceil(mPairs / mc) : 0, fc ? Math.ceil(fPairs / fc) : 0, 1));
  const ms = stream(male, total);
  const fs = stream(female, total);
  const take = (st: [number, number][], count: number, g: CourtGender, used: Set<number>): Court[] => {
    const out: Court[] = [];
    for (let i = 0; i < st.length && out.length < count; i++) {
      const [a, b] = st[i];
      if (used.has(a) || used.has(b)) continue;
      used.add(a).add(b);
      out.push({ a, b, gender: g });
      st.splice(i, 1);
      i--;
    }
    return out;
  };
  for (let r = 0; r < total; r++) {
    const used = new Set<number>();
    const courtsRow = [...take(ms, mc, 'male', used), ...take(fs, fc, 'female', used)];
    if (courtsRow.length) rows.push({ courts: courtsRow, done: false });
  }
  return rows;
}

function genderOf(teams: Team[], a: number, b: number): CourtGender {
  const ga = teams.find((t) => t.no === a)?.gender ?? 'mixed';
  const gb = teams.find((t) => t.no === b)?.gender ?? 'mixed';
  return ga === gb ? ga : 'mixed';
}

/** 整数入力の検証。範囲外や数字以外は null */
export function parseCount(raw: string, min: number, max: number): number | null {
  if (!/^\d{1,2}$/.test(raw.trim())) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

/** 管理者の移動とメンバーの自己選択をあわせた最終所属 */
export function effectiveTeams(
  teams: Team[],
  moves: Record<string, number>,
  picks: Record<string, { team: number; at: number } | undefined>,
): Team[] {
  const result = teams.map((t) => ({ ...t, members: [...t.members] }));
  for (const [memberId, pick] of Object.entries(picks)) {
    if (!pick) continue;
    const target = result.find((t) => t.no === pick.team);
    if (!target) continue;
    const current = result.find((t) => t.members.includes(memberId));
    if (!current) continue; // チーム分け対象外の人は動かさない
    if ((moves[memberId] ?? 0) > pick.at) continue; // 管理者の後の移動を優先
    if (current === target) continue;
    current.members = current.members.filter((m) => m !== memberId);
    target.members.push(memberId);
  }
  return result;
}
