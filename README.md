# DO!（バスケットボールサークル運営アプリ）

スマートフォン向けのサークル運営アプリです。カレンダー・参加予定、当日のチェックイン、チーム分けと対戦表、参加履歴、お知らせ、備品、運営マニュアル、問い合わせを 1 つにまとめています。

- 仕様書: [docs/BasuDO_v2_仕様書.md](docs/BasuDO_v2_仕様書.md)
- 構成: React + TypeScript + Vite / Firebase Authentication + Cloud Firestore / Vercel

## すぐ試す（デモモード）

```bash
npm install
npm run dev
```

Firebase の環境変数がないときは、自動的に **デモモード**（Firebase に書き込まない）で起動します。

- デモの日付は `2026-12-10`（練習あり・69 人チェックイン済み・8 チーム・2 コート）と `2026-12-11`（練習なし）を画面上部で切り替えられます
- デモの管理者パスワード: `demo1234`（メニュー → 管理者になる）
- 再読み込みすると初期状態に戻ります

## 本番（クラウド）の設定

### 1. Firebase

1. Firebase コンソールでプロジェクトを作成
2. **Authentication** → ログイン方法で「メール / パスワード」を有効化
3. **Firestore Database** を作成（リージョンは `asia-northeast1` 推奨）
4. プロジェクトの設定 → マイアプリ → ウェブアプリを追加し、設定値を控える
5. セキュリティルールをデプロイ（Vercel はルールをデプロイしないので、ルールを変えたときは毎回実行）

```bash
cd tools && npm install
npx firebase login
npx firebase deploy --only firestore:rules --project <FirebaseプロジェクトID> --config ../firebase.json
```

### 2. 環境変数

`.env.example` を `.env.local` にコピーして値を入れます（`.env.local` はコミットしません）。

| 変数 | 内容 |
|---|---|
| `VITE_FIREBASE_API_KEY` | apiKey |
| `VITE_FIREBASE_AUTH_DOMAIN` | authDomain |
| `VITE_FIREBASE_PROJECT_ID` | projectId |
| `VITE_FIREBASE_STORAGE_BUCKET` | storageBucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | messagingSenderId |
| `VITE_FIREBASE_APP_ID` | appId |

### 3. Vercel

1. Vercel で「Add New → Project」→ GitHub の `DO-2` を Import（Framework Preset: Vite）
2. Project Name を `doforcircle` にすると `https://doforcircle.vercel.app` になります
3. Settings → Environment Variables に上の 6 つを Production / Preview / Development すべてに登録
4. `main` への push で自動デプロイされます
5. Firebase の Authentication → 設定 → 承認済みドメインに `doforcircle.vercel.app` を追加

### 4. 大規模サンプル「同好会」（ID 10000002）

デモではなく、実際に参加・編集できるクラウドのコミュニティです（メンバー 150 人はすべてダミー名）。

```bash
cd tools && npm install
# Firebase コンソール → プロジェクトの設定 → サービスアカウント → 新しい秘密鍵（リポジトリの外に保存）
GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json npm run seed:dokokai
```

実行時に初期の管理者パスワードが **一度だけ** 表示されます。アプリで ID `10000002` に参加し、「管理者になる」で入力してください。

## 開発・検証

```bash
npm run build        # 型チェック + 本番ビルド
npm test             # ロジックの単体テスト（vitest）
cd tools && npm run test:rules           # Firestore ルールのテスト（エミュレータ、Java が必要）
cd tools && npm run seed:dokokai:emulator  # 同好会の投入をエミュレータで確認
```

エミュレータでアプリごと動かす場合:

```bash
cd tools && npx firebase emulators:start --only firestore,auth --project demo-do-rules --config ../firebase.json
npm run dev:emulator   # 別のターミナルで（.env.emulator を使用）
```

## データ構造（Firestore）

```text
communityDirectory/{id}              名前・人数（公開。パスワード類は置かない）
users/{uid}                          参加中のコミュニティ ID 一覧（本人のみ）
communities/{id}/members/{uid}       プロフィール（本人のみ書き込み）
communities/{id}/memberNames/{hash}  表示名の重複防止（正規化した名前のハッシュ）
communities/{id}/memberState/{uid}   参加予定・チェックイン・チーム選択（本人のみ）
communities/{id}/admin/config        管理者 UID 一覧（最後の管理者は外せない・削除不可）
communities/{id}/admin/secret        管理者パスワードの SHA-256（クライアントから読めない）
communities/{id}/adminClaims/{uid}   管理者になるときのパスワード証明（本人のみ）
communities/{id}/appState/{key}      schedules / news / gear / gear-status / manual / community-meta
communities/{id}/sessions/{date}     公開済みのチーム・対戦表・当日名簿
communities/{id}/drafts/{date}       公開前のドラフト（管理者のみ）
communities/{id}/inquiries/{id}      匿名の問い合わせ（管理者のみ読める）
communities/{id}/ratings/{id}        運営評価（UID なし・管理者は集計のみ表示）
communities/{id}/surveyStatus/{uid}  評価の回答済み・非表示の期間（本人のみ）
```

共有データは `version` 付きで保存し、他の端末が先に更新していた場合は上書きせずに「最新を読み込んだのでもう一度操作してください」と通知します（ルール側でも `version` の +1 を強制）。
