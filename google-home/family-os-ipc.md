# Family OS共通音声ブリッジ v3.29.0
Linux限定、既存 google-home/.env.local に GH_FAMILY_OS_IPC=1 を設定して明示有効化。同一Unixユーザー・既存ブリッジのlifetime flockが信頼境界。ソケット .local/family-os.sock、親ディレクトリ700、ソケット600。TCP公開・Firestoreルール変更なし。既存ブリッジを単一Cast実行主体とし、既存通知を優先、両方の静音時間、ミュート・他メディア再生を尊重。許可済みスピーカーUUIDを使用し、曖昧な再生結果は再試行しない。bridge_busyのみ期限内再試行。既存クラウド認証設定の鮮度が前提。
## 試験版から正式版への移行
通知・バス監視時間外に実施。git status --short と現在のHEADを確認し、追跡ファイル変更があれば中止。既知の未追跡package-lock.jsonは消さない。git fetch origin main、git switch main、git merge --ff-only origin/main の順。正式mainにv3.29.0が反映されていることを確認してから実施。既存設定・.local・delivery.jsonを保持。テスト成功後 sudo systemctl restart asobu-google-home.service。Family OSのworker.env のsharedモード・ソケットパスは維持。双方から音声試験、機器検出・静音を確認。依存関係・Firestoreルール変更なし。失敗時はサービス停止後、控えた旧コミットへ切り戻して再起動。
## 無効化
GH_FAMILY_OS_IPCを外してブリッジ再起動するとFamily OS連携のみ無効。Family OSは直接Castへ自動フォールバックしない。既存通知は維持。

## v3.30.0 読取専用状態照会
既存の同一Unixユーザー専用ソケットへ `op: status` と有効期限を送る。応答はバージョン、ready/disabled/unavailable、待機件数、処理中、最終クラウド接続確認時刻のみ。Cast再生・機器探索・追加Firestore読取は行わない。個人情報・認証情報を返さない。既存の scan/speak は変更なし。Family OS側の状態照会非対応版でも既存音声は利用可能。
