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
