# Google Home 音声タイマー（v3.38.0 開発版）
## 仕様
- STEP1: Matterbridge の8個の明示コマンドを127.0.0.1:18790で受付。POST、Basic認証、固定URL、空ボディまたは厳密な{}のみ。子ども単位の多重実行・3秒以内の再操作を拒否。トグルは使用しない。
- STEP2: iPadと同じ timer-operations.js / timer-policy.js を使用。従来・日次上限、動画上限、休憩、特例、日付跨ぎ、利用履歴・日次報酬同期を維持。従来モードのゲーム機は保護者指定、日次上限モードは従来通りsw1。音声からの直接切替・一時停止・再開・取消・過去訂正・報酬受取・保護者操作は対象外。
- STEP3: Google Home通知専用Firebase UIDに限り、保護者が明示許可した子どもの開始・終了と必要な日次確定履歴だけを許可。members登録・Admin SDK・サービスアカウント鍵不要。googleHome/timerInput は初期未作成（無効）。既存通知設定のenabledも必要。専用UIDが設定・報酬・他の子どもを書き換えることは不可。操作履歴は actorRole=voice（画面表示Google Home）。
- STEP4: 結果音声は既存Family OS共通IPCを利用し、子ども別に固定指定されたスピーカーにベストエフォートで出力。発話元スピーカーの自動判別・声紋認証はない。静音・ミュート・再生中・既存通知優先で省略される場合がある。HTTP成功はFirestoreコミットの成功で、音声再生成功を意味しない。
- 音声発話者の本人認証はない。兄弟が相手のタイマーを操作できる。機器そのものを停止する仕組みではない。Webhookに発話IDはなく、離れた時刻の再送を完全には区別できない。自動リトライを設定しない。
## 開発版の試験（公開前）
Node.js 22以上、Java 21、既存のnpm lockfileを使用する。npm ci、npm test、npm run test:rules。新規テスト: tests/voice-timer-input.test.mjs と tests/firestore-rules.v338-voice.test.mjs。実機でGoogle HomeとMatterbridgeも確認する。すべて成功するまではmainにマージ・ルール公開・ライブサービスの起動を行わない。
## 公開順
1. 既存FirestoreインデックスをFirebase Consoleで棚卸し。sessions（collection scope）childId ASC + end DESC を追加し、状態がEnabledになるまで待つ。firestore.indexes.json に宣言済み。既存インデックスを削除しない。既存の未管理インデックスがある場合、deploy --only firestore:indexes の削除確認に安易に同意しない。
2. 新Rulesを公開し、正常系・権限エラー・既存報酬を確認後にPagesを公開、全端末をv3.38.0に更新。保護者設定はまだOFF。
3. Ubuntuの既存asobu-yasumu checkoutでgit statusとHEADを確認、承認済みmainへのfast-forwardのみ。既存の通知用.env.local、.local、IPCを保持。既存通知サービスは変更不要。
4. 同じUbuntu一般ユーザーとして bash google-home/install-voice-timer.sh を実行。ローカルtokenファイルを新規作成し、ユーザーsystemdユニットを登録する。未起動・未有効。tokenの内容はGitやチャットへ貼らない。
## 先行プレビュー（Firebase書込なし）
同じUbuntuユーザー、リポジトリルートで実行:
```bash
GH_VOICE_TIMER_TOKEN_FILE="$HOME/.config/asobu-voice-timer/token" node google-home/voice-timer-service.mjs
```
別端末のSSHセッションで同じユーザーとして:
```bash
set +x
token="$(cat "$HOME/.config/asobu-voice-timer/token")"
curl -fsS -u "family-os:$token" -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:18790/voice-timer/older-game-start
unset token
```
期待結果: mode=preview, command.child=older, mode=game, action=start。プレビューを停止してから本番サービスを起動する。
## Matterbridge 設定
既存の給食照会と同じmatterbridge-webhooksのPOST/Basic認証方式を使用。8個のモーメンタリースイッチを追加し、オン時だけ次の固定パスへ送る。オフ時は何もしない。ユーザー名 family-os、パスワードは専用token。127.0.0.1:18790以外へ公開しない。既存の給食・部屋別スイッチを変更しない。
|対象|指示|パス|
|---|---|---|
|子ども1|ゲーム開始|/voice-timer/older-game-start|
|子ども1|ゲーム終了|/voice-timer/older-game-end|
|子ども1|動画開始|/voice-timer/older-video-start|
|子ども1|動画終了|/voice-timer/older-video-end|
|子ども2|ゲーム開始|/voice-timer/younger-game-start|
|子ども2|ゲーム終了|/voice-timer/younger-game-end|
|子ども2|動画開始|/voice-timer/younger-video-start|
|子ども2|動画終了|/voice-timer/younger-video-end|
Google Homeでそれぞれの実名と開始・終了を発話するルーティンを作成し、対応するスイッチをオンにする。スイッチは短時間で自動オフ（終了操作とは別）。Matterbridgeの実際の設定画面・日本語認識は実機で確認する。
## 有効化・受入
保護者画面→Google Home連携→「Google Homeからタイマーを操作」で各子どもの許可、ゲーム機、回答先を保存。全体ONは最後。通知側のGoogle Home連携もON、共通IPCが正常であることを確認。プレビュー停止後:
```bash
systemctl --user enable --now asobu-voice-timer.service
systemctl --user is-active asobu-voice-timer.service
systemctl --user is-enabled asobu-voice-timer.service
journalctl --user -u asobu-voice-timer.service -n 20 --no-pager
```
確認: 両子の8操作、iPadと相互操作、別モード動作中の拒否、休憩中/上限超過/動画枠到達の拒否、特例、日次モードの履歴と報酬、重複指示、許可OFF、静音/再生中、再起動後の復帰。実データに不正な記録を作らない。HTTP/音声の結果が不明ならiPadで状態を確認し、自動再送しない。旧通知機能の回帰確認も行う。
## 切り戻し
先に保護者画面で全体OFF（または許可を個別OFF）にし、ルールで書込拒否を確認。systemctl --user disable --now asobu-voice-timer.service。8スイッチのオートメーションを無効化する。既存Google Home通知とiPad操作を維持。Firestore Rulesの切り戻しは新機能OFF後、旧クライアントと整合する承認済み版へ。保存済み履歴・設定・資格情報を削除しない。
