# あそぶ・やすむ

## 開発とデプロイ

- `.github/workflows/verify.yml`: PRと`main`でアプリ・Firestoreルールの回帰テスト
- `.github/workflows/deploy-firestore-rules.yml`: `main`でルール変更後、テストが成功した場合にFirebaseへ自動公開
- [Firestoreルール自動公開の初期設定・運用手順](docs/FIRESTORE-AUTO-DEPLOY.md)

**重要:** Firestoreの自動公開は、初回のGoogle Cloud OIDC設定とGitHub repository variable
`FIREBASE_WIF_PROVIDER`の登録が終わるまでスキップされます。

## v3.29.0 Family OS共通音声連携
[Ubuntu共通音声ブリッジの運用・更新手順](google-home/family-os-ipc.md)。既存Google Homeサービスを共用するオプトイン機能。Firestoreルールの変更なし。

## v3.30.0 Family OS横断管理
[共通音声IPCの読取専用状態照会](google-home/family-os-ipc.md)。既存設定・Firebaseルール・通知動作は維持。

## v3.31.0 Family OS保護者SSO
専用family-sso.htmlはFamily OSから明示的に開いた別ウィンドウ専用。初回は正しいTailscale HTTPS originを手入力して登録し、保護者アカウントをFirebaseへ直接再認証する。トークンは固定origin・同一ウィンドウ・nonceで検証しURLに載せない。子ども用認証・Firestoreルール・既存UIDは維持。既存ログイン済みアカウントの自動上書きなし。SSOセッションはブラウザーセッション限定。Family OSの設定を要する。

## v3.32.0 動画の日次上限
保護者設定の動画上限（既存の videoLimitMinutes、既定30分）を子ども別の日本時間日次累計に適用する。中断は消費せず、終了・ゲーム切替・休憩は枠を復活させない。外部動画アプリを強制終了する機能ではない。初日の従来履歴は初回操作時に参照し、日次累計をプロフィールへ保存。旧形式の日付跨ぎ中断履歴の按分は近似。既存の休憩ルールは維持。Firestoreルール公開後に全端末を更新し、Google Home連携PCも更新する。

## v3.33.0 ポケモンを逃がす匹数の選択
保護者画面の「ポケモンを逃がす」で1〜5匹を選択（初期1匹、所持数を超える選択は禁止）。対象はランダム、確認後に所持・獲得履歴・相棒・チーム・通知を従来と同じトランザクションで更新する。開始忘れの指摘3回への対応は従来通り1匹。FirestoreルールとWebアプリを更新する。Google Home連携サービスの変更なし。

## v3.34.0 公式図鑑の外部リンク制限
保護者の基本設定 `allowKidPokedexLinks`（既定 false）で子ども画面の図鑑・獲得・進化・活動カレンダーの公式図鑑リンクをまとめて制御。Firestore同期済みかつオンライン時のみONを許可。保護者画面のリンクは維持。アプリ内図鑑・報酬・名称取得は変更なし。端末全体のブラウズやすでに開いた外部ページの制御はできない。既存の保護者専用settings書込権限を利用するためFirestoreルール変更、Google Homeサービス更新は不要。
