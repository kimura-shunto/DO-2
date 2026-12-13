import { describe, expect, it } from 'vitest';
import { generateMatches, parseCount, roundRobin, splitTeams, type Player } from './teams';
import { pruneNews, scheduleNews } from './news';
import { surveyBucket } from './survey';
import { normalizeName } from './normalize';
import { randomCommunityId } from './crypto';
import { seasonOf } from './history';
import { buildDemoData } from './demo';
import type { TeamSettings } from './types';

const settings = (o: Partial<TeamSettings> = {}): TeamSettings => ({
  mode: 'mixed', focus: 'male', mixed: { teams: 4, courts: 2 }, male: { teams: 4, courts: 1 }, female: { teams: 2, courts: 1 }, ...o,
});
const players = (m: number, f: number): Player[] => [
  ...Array.from({ length: m }, (_, i) => ({ id: `m${i}`, gender: 'male' as const, name: `m${i}` })),
  ...Array.from({ length: f }, (_, i) => ({ id: `f${i}`, gender: 'female' as const, name: `f${i}` })),
];

describe('対戦表', () => {
  it('1 試合目は 1 vs 2 / 3 vs 4 の隣接ペア', () => {
    const { teams } = splitTeams(players(20, 12), settings());
    const rows = generateMatches(teams, settings());
    expect(rows[0].courts.map((c) => [c.a, c.b])).toEqual([[1, 2], [3, 4]]);
  });
  it('総当たりで同じ組み合わせが偏らない', () => {
    const rounds = roundRobin([1, 2, 3, 4, 5, 6]);
    const pairs = rounds.flat().map(([a, b]) => `${a}-${b}`);
    expect(new Set(pairs).size).toBe(15);
    expect(rounds[0]).toEqual([[1, 2], [3, 4], [5, 6]]);
  });
  it('同じ時間帯に同じチームが 2 コートに出ない', () => {
    const { teams } = splitTeams(players(30, 20), settings({ mixed: { teams: 7, courts: 2 } }));
    for (const r of generateMatches(teams, settings({ mixed: { teams: 7, courts: 2 } }))) {
      const nos = r.courts.flatMap((c) => [c.a, c.b]);
      expect(new Set(nos).size).toBe(nos.length);
    }
  });
  it('男女別: 女子が 2 チーム未満なら混合にフォールバック', () => {
    const s = settings({ mode: 'separate', female: { teams: 1, courts: 1 } });
    const r = splitTeams(players(20, 5), s);
    expect(r.fellBack).toBe(true);
    expect(r.teams.every((t) => t.gender === 'mixed')).toBe(true);
  });
  it('男女別: 男子コートと女子コートを割り当てる', () => {
    const s = settings({ mode: 'separate', male: { teams: 4, courts: 1 }, female: { teams: 2, courts: 1 } });
    const { teams } = splitTeams(players(24, 12), s);
    const rows = generateMatches(teams, s);
    expect(rows[0].courts.map((c) => c.gender)).toEqual(['male', 'female']);
  });
  it('チェックイン済みの全員がどこかのチームに入る', () => {
    const ps = players(37, 31);
    const { teams } = splitTeams(ps, settings({ mixed: { teams: 8, courts: 2 } }));
    expect(teams.flatMap((t) => t.members).sort()).toEqual(ps.map((p) => p.id).sort());
  });
  it('整数入力の検証', () => {
    expect(parseCount('12', 1, 30)).toBe(12);
    for (const bad of ['0', '-1', '1.5', 'a', '', '100']) expect(parseCount(bad, 1, 30)).toBeNull();
  });
});

describe('ニュース', () => {
  it('対象日を本文に明記する', () => {
    const n = scheduleNews('added', ['2026-11-07', '2026-11-02', '2026-11-03'], '運営');
    expect(n.body).toBe('11/2、11/3、11/7の予定が追加されました。');
    expect(scheduleNews('changed', ['2026-12-04'], '').body).toBe('12/4の予定が変更されました。');
  });
  it('3 か月より前を整理し新しい順', () => {
    const now = Date.UTC(2026, 11, 13, 3);
    const mk = (id: string, t: number) => ({ id, title: id, body: '', dates: [], source: 'admin' as const, author: '', createdAt: t });
    const r = pruneNews([mk('old', Date.UTC(2026, 8, 1)), mk('a', Date.UTC(2026, 10, 1)), mk('b', Date.UTC(2026, 11, 1))], now);
    expect(r.map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('その他', () => {
  it('評価は 2 か月の固定バケット', () => {
    expect(surveyBucket('2026-01-20')).toBe('2026-01');
    expect(surveyBucket('2026-02-01')).toBe('2026-01');
    expect(surveyBucket('2026-12-10')).toBe('2026-11');
  });
  it('名前の正規化（全角半角・大文字小文字・空白）', () => {
    expect(normalizeName('ＢＯＢ')).toBe(normalizeName('bob'));
    expect(normalizeName('佐藤　太郎')).toBe(normalizeName('佐藤太郎'));
    expect(normalizeName('ｻﾄｳ')).toBe(normalizeName('サトウ'));
  });
  it('コミュニティ ID は 8 桁', () => {
    for (let i = 0; i < 200; i++) expect(randomCommunityId()).toMatch(/^[1-9]\d{7}$/);
  });
  it('季節の区切り', () => {
    expect(seasonOf('2026-12').label).toBe('26冬');
    expect(seasonOf('2027-02').label).toBe('26冬');
    expect(seasonOf('2026-03').label).toBe('26春');
  });
  it('デモ: 12/10 は 64 人以上・男女混在、12/11 は練習なし、毎回同じデータ', () => {
    const d = buildDemoData();
    const inCount = d.members.filter((m) => d.memberStates[m.uid].checkins['2026-12-10']?.status === 'in');
    expect(inCount.length).toBeGreaterThanOrEqual(64);
    expect(new Set(inCount.map((m) => m.gender)).size).toBe(2);
    expect(d.schedules.some((s) => s.kind === 'practice' && s.date === '2026-12-11')).toBe(false);
    expect(d.sessions['2026-12-10'].teams!.length).toBeGreaterThanOrEqual(4);
    expect(d.sessions['2026-12-10'].matches!.length).toBeGreaterThan(1);
    expect(JSON.stringify(buildDemoData())).toBe(JSON.stringify(d));
  });
});
