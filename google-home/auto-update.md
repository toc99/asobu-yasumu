# Ubuntu Google Home bridge automatic update (opt-in)

独立したユーザーsystemdタイマーを使用し、既存asobu-google-home.serviceの実行ユーザーだけで更新する。03:15 JSTに実行し、02–04時の範囲外は通常更新しない。最新mainのPages release.json SHAとRules/Pages公開ジョブ成功を照合。既存の家庭通知が待機中・再生中・クラウド認証未確認なら更新しない。トラッキングされた変更がないmain、fast-forward、互換性を保てる限定ソース、構文検査を要求する。依存、Firestore Rules、設定、root監視収集スクリプト、unit変更などは手動レビュー。Webだけの変更では再起動しない。通信断、認証・公開未確認は停止。復旧は旧コードを戻し再起動するが、通知履歴や運用データの巻戻しはしない。失敗SHAは繰返さない。復旧失敗時は手動対応。

初回は本PRがmainに入り、既存Rules/Pages公開が成功したことを確認する。既存チェックアウトを稼働中にgit pullせず、承認済みmainから二つのインストール資材を一時ディレクトリへ取り出す。Ubuntuのhomeadminとしてinstall-auto-update.shを実行する。独立エージェントとユーザーunitを登録するだけで有効化・root操作はしない。既存エージェントがある場合は停止し、レビューして別途更新する。

rootの作業は限定された2コマンドの許可のみ。sudo visudo -f /etc/sudoers.d/msys-asobu-bridge-update で実ユーザー名を確認して次の一行を設定し、visudo -cで確認する。

homeadmin ALL=(root) NOPASSWD: /usr/bin/systemctl stop asobu-google-home.service, /usr/bin/systemctl start asobu-google-home.service

sudo -lで許可対象を確認。ワイルドカード、任意サービス、daemon-reload、root shell、リポジトリの任意スクリプト実行は許可しない。既存unitはhomeadminで動くことをインストーラーとエージェントが検証する。

dry run: flock -n ~/.local/state/msys-bridge-agent/agent.lock node ~/.local/lib/msys-bridge-agent/agent.mjs --check 。Webのみ差分/同一SHAなら再起動なしが正常。互換性のない差分、認証未確認、ローカル変更、既存トランザクションなどは手動対応。問題がなければ systemctl --user enable --now msys-bridge-agent.timer 。systemctl --user list-timers msys-bridge-agent.timer と journalctl --user -u msys-bridge-agent.service -n 30 --no-pager で確認。初回実際のbridge更新・実機通知は別途確認。

停止: systemctl --user disable --now msys-bridge-agent.timer 。処理中にはgit pullしない。失敗した更新や復旧待ちのstate.jsonは消さず、サービス/HEAD/ソケットを確認し管理者が判断する。root監視収集器や他の家庭内サービスは対象外。
