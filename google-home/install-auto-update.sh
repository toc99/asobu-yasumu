#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $(id -u) != 0 ]]
user=$(id -un)
home=$HOME
[[ $user =~ ^[a-zA-Z0-9_-]+$ && $home =~ ^/[a-zA-Z0-9_./-]+$ ]]
node_bin=$(command -v node)
[[ $node_bin =~ ^/[a-zA-Z0-9_./-]+$ ]]
[[ $(systemctl show asobu-google-home.service -p User --value) == "$user" ]]
src=$(cd -- "$(dirname -- "$0")" && pwd)
node --check "$src/auto-update.mjs"
install -d -m 700 "$home/.local/lib/msys-bridge-agent" "$home/.local/state/msys-bridge-agent" "$home/.config/systemd/user"
# Initial installation only; do not overwrite an installed independent agent.
test ! -e "$home/.local/lib/msys-bridge-agent/agent.mjs"
install -m 700 "$src/auto-update.mjs" "$home/.local/lib/msys-bridge-agent/agent.mjs"
cat > "$home/.config/systemd/user/msys-bridge-agent.service" <<EOF
[Unit]
Description=M-Sys compatible Asobu bridge updater

[Service]
Type=oneshot
ExecStart=/usr/bin/flock -n -E 75 %h/.local/state/msys-bridge-agent/agent.lock $node_bin %h/.local/lib/msys-bridge-agent/agent.mjs
TimeoutStartSec=420
UMask=0077
EOF
cat > "$home/.config/systemd/user/msys-bridge-agent.timer" <<'EOF'
[Unit]
Description=Overnight Asobu bridge maintenance

[Timer]
OnCalendar=*-*-* 03:15:00 Asia/Tokyo
Persistent=false

[Install]
WantedBy=timers.target
EOF
# The two exact root service actions must be reviewed and configured separately.
# No root-owned script is copied or executed from the repository.
systemctl --user daemon-reload
echo 'Agent installed, NOT enabled. Follow auto-update.md for the narrow sudo permission and dry run.'
