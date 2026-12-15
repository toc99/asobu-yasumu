# Google Home 音声タイマー（v3.38.0 開発版）
## 仕様
- STEP1: Matterbridge の8操作・12照会の明示コマンドを127.0.0.1:18792で受付。POST、Basic認証、固定URL、空ボディまたは厳密な{}のみ。子ども単位の多重実行・3秒以内の再操作を拒否。トグルは使用しない。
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
4. Ubuntuで `ss -H -ltn 'sport = :18792'` の出力が空であることを確認。同じUbuntu一般ユーザーとして bash google-home/install-voice-timer.sh を実行。ローカルtokenファイルを新規作成し、ユーザーsystemdユニットを登録する。未起動・未有効。tokenの内容はGitやチャットへ貼らない。
## 先行プレビュー（Firebase書込なし）
同じUbuntuユーザー、リポジトリルートで実行:
```bash
GH_VOICE_TIMER_TOKEN_FILE="$HOME/.config/asobu-voice-timer/token" node google-home/voice-timer-service.mjs
```
別端末のSSHセッションで同じユーザーとして:
```bash
set +x
token="$(cat "$HOME/.config/asobu-voice-timer/token")"
curl -fsS -u "family-os:$token" -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:18792/voice-timer/older-game-start
unset token
```
期待結果: mode=preview, command.child=older, mode=game, action=start。プレビューを停止してから本番サービスを起動する。
## Matterbridge 設定
既存の給食照会と同じmatterbridge-webhooksのPOST/Basic認証方式を使用。20個（操作8・照会12）のモーメンタリースイッチを追加し、オン時だけ次の固定パスへ送る。オフ時は何もしない。ユーザー名 family-os、パスワードは専用token。127.0.0.1:18792以外へ公開しない。既存の給食・部屋別スイッチを変更しない。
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
先に保護者画面で全体OFF（または許可を個別OFF）にし、ルールで書込拒否を確認。systemctl --user disable --now asobu-voice-timer.service。20スイッチのオートメーションを無効化する。既存Google Home通知とiPad操作を維持。Firestore Rulesの切り戻しは新機能OFF後、旧クライアントと整合する承認済み版へ。保存済み履歴・設定・資格情報を削除しない。

## 追加開発: 子ども別の残り時間・経過時間（未公開）
開始・終了とは別の読取専用コマンド。既存の子ども別許可・回答先と共通IPCを使用し、Firestoreへの書き込み、報酬、タイマーの操作は行わない。開始・終了8個に加え、各子どもについて game/video/active × remaining/elapsed の6個、計12個の照会Webhookを追加する。例えば /voice-timer/older-game-remaining、/voice-timer/younger-video-elapsed、/voice-timer/older-active-remaining。実名はGoogle Homeルーティンだけで設定しリポジトリに保存しない。active は現在の種別を自動選択する。日次モードの未利用中は共通枠を回答する。
従来ゲームはお知らせ時間（強制上限ではない）、動画は日次動画枠、日次モードは共通枠も考慮。特例利用は切替前の利用分を含む許可枠。経過は現在のセッションから休止時間を除く。日付跨ぎで当日動画履歴の取得が必要な場合は既存の子ども別・当日・501件制限クエリを使用し、取得失敗時は確認できない旨を回答する。HTTPレスポンス・ログに氏名や時間を返さない。発話元判別なし、既存の静音・ミュート・音声競合・選択スピーカー制約に従う。保護者の既存タイマー操作許可と照会許可は共通（分離は別途設計）。Webhook自動再試行は無効化。
公開前に node --test tests/voice-timer-input.test.mjs tests/voice-timer-query.test.mjs、全テスト・Rulesエミュレーター、現行mainとの統合、リリース番号の重複解消、18792の空き確認（18790は既存Matterbridge管理UIとの競合を避けるため使用しない）を行う。既存ポートの利用状況を確認するまではインストール・サービス起動しない。音声実機確認: 両子の各照会、日次上限とペナルティ、一時停止、切替、日付跨ぎ、未利用、特例、認証・許可OFF、通信断、静音、連続照会。現在の開発ブランチは本番公開していない。

受付ポートは18792を既定候補とする。空いていなければ既存サービスを停止せず、`GH_VOICE_TIMER_PORT=<空きポート> bash google-home/install-voice-timer.sh` を使用し、プレビュー起動時の同変数と全Webhookの宛先も同じ値に揃える。既存ユニットに差分があれば上書きせず終了する。
