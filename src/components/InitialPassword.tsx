import { useState } from 'react';
import { Modal } from '../ui/dialogs';

/** 初期管理者パスワードを一度だけ表示する */
export function InitialPassword({ id, name, password, close }: { id: string; name: string; password: string; close: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="コミュニティを作成しました" onClose={close}>
      <p>「{name}」を作成しました。あなたが最初の管理者です。</p>
      <dl className="kv">
        <dt>コミュニティ ID</dt>
        <dd className="mono big">{id}</dd>
        <dt>管理者パスワード</dt>
        <dd className="mono big">{password}</dd>
      </dl>
      <p className="warn-box">
        <b>この画面を閉じると再表示できません。</b>
        管理者パスワードは安全な場所に控えてください。他の人を管理者にするときに使います。パスワードはハッシュ化して保存され、運営側でも確認できません。
      </p>
      <div className="row-end">
        <button className="btn" onClick={() => navigator.clipboard?.writeText(`コミュニティ ID: ${id}\n管理者パスワード: ${password}`).then(() => setCopied(true))}>
          {copied ? 'コピーしました' : 'コピー'}
        </button>
        <button className="btn primary" onClick={close}>控えたので閉じる</button>
      </div>
    </Modal>
  );
}
