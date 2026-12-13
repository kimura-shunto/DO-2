import { sha256Hex } from './crypto';

/**
 * 表示名の重複判定用正規化。
 * NFKC で全角/半角・互換文字をそろえ、小文字化し、空白を除去する。
 * ひらがな/カタカナはそれぞれ別の名前として扱う。
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/[\s　]+/g, '').trim();
}

export function nameKey(name: string): Promise<string> {
  return sha256Hex(`do-name:${normalizeName(name)}`);
}

export const DUPLICATE_NAME_MESSAGE =
  'この名前は同じコミュニティで既に使われています。名字や括弧を付けてください（例: 佐藤（父）、佐藤（1年））';
