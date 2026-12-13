/** 暗号学的乱数による 8 桁のコミュニティ ID（先頭は 1–9） */
export function randomCommunityId(): string {
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  const first = (buf[0] % 9) + 1;
  const rest = String(buf[1] % 10_000_000).padStart(7, '0');
  return `${first}${rest}`;
}

const PW_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
/** 紛らわしい文字を除いた 12 文字の初期パスワード */
export function randomPassword(len = 12): string {
  const out: string[] = [];
  const buf = new Uint32Array(len * 2);
  crypto.getRandomValues(buf);
  for (let i = 0; out.length < len && i < buf.length; i++) {
    // モジュロバイアスを避ける
    const limit = Math.floor(0x1_0000_0000 / PW_CHARS.length) * PW_CHARS.length;
    if (buf[i] < limit) out.push(PW_CHARS[buf[i] % PW_CHARS.length]);
  }
  while (out.length < len) out.push(PW_CHARS[crypto.getRandomValues(new Uint8Array(1))[0] % PW_CHARS.length]);
  return out.join('');
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 管理者パスワードのハッシュ（コミュニティ ID をソルトに使う） */
export function adminPasswordHash(communityId: string, password: string): Promise<string> {
  return sha256Hex(`do-admin:${communityId}:${password}`);
}

export function uid(prefix = ''): string {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return prefix + [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 14);
}
