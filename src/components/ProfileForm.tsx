import { POSITIONS, YEARS, type Gender, type Position, type Year } from '../lib/types';
import type { Profile } from '../lib/backend';

export const emptyProfile = (): Profile => ({ name: '', gender: 'male', year: 'B1', position: 'ガード' });

export function ProfileFields({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  return (
    <>
      <label>
        表示名
        <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={20} placeholder="例: 佐藤（1年）" autoComplete="nickname" />
      </label>
      <div className="form-row">
        <label>
          性別
          <select value={value.gender} onChange={(e) => onChange({ ...value, gender: e.target.value as Gender })}>
            <option value="male">男</option>
            <option value="female">女</option>
          </select>
        </label>
        <label>
          学年
          <select value={value.year} onChange={(e) => onChange({ ...value, year: e.target.value as Year })}>
            {YEARS.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        <label>
          ポジション
          <select value={value.position} onChange={(e) => onChange({ ...value, position: e.target.value as Position })}>
            {POSITIONS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
      </div>
    </>
  );
}

export function validateProfile(p: Profile): string {
  if (!p.name.trim()) return '表示名を入力してください';
  if (p.name.trim().length > 20) return '表示名は 20 文字以内にしてください';
  return '';
}
