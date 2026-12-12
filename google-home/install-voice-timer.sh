#!/usr/bin/env bash
# Register a disabled opt-in local service. Does not change Firebase, Matterbridge or existing services.
set -euo pipefail
umask 077
[[ "$(id -u)" != 0 ]] || { echo 'Run as the existing bridge user.' >&2; exit 1; }
cd -- "$(dirname -- "$0")/.."
repo="$PWD"; node="$(command -v node)"
cfg="$HOME/.config/asobu-voice-timer"; units="$HOME/.config/systemd/user"
for p in "$repo" "$node" "$cfg" "$units"; do [[ "$p" =~ ^/[a-zA-Z0-9_./-]+$ ]] || { echo 'Unsafe unit path' >&2; exit 1; }; done
"$node" -e 'if(+process.versions.node.split(".")[0]<22)process.exit(1)'
[[ -f "$repo/google-home/.env.local" && ! -L "$repo/google-home/.env.local" && -O "$repo/google-home/.env.local" && "$(stat -c %a "$repo/google-home/.env.local")" == 600 ]] || { echo 'Existing protected bridge credentials required.' >&2; exit 1; }
"$node" --check google-home/voice-timer-service.mjs
"$node" --test tests/voice-timer-input.test.mjs
install -d -m 700 "$cfg"
[[ ! -L "$cfg" && -O "$cfg" && "$(stat -c %a "$cfg")" == 700 ]] || exit 1
if [[ ! -e "$cfg/token" && ! -L "$cfg/token" ]]; then
 (set -o noclobber; "$node" -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex")+"\n")' > "$cfg/token")
fi
[[ -f "$cfg/token" && ! -L "$cfg/token" && -O "$cfg/token" && "$(stat -c %a "$cfg/token")" == 600 ]] || exit 1
mkdir -p "$units"
tmp="$(mktemp "$units/.asobu-voice-timer.XXXXXX")"
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp" <<EOF
[Unit]
Description=Asobu Yasumu voice timer input
[Service]
Type=simple
WorkingDirectory=$repo
Environment=GH_VOICE_TIMER_TOKEN_FILE=$cfg/token
Environment=GH_VOICE_TIMER_PORT=18790
ExecStart=$node --env-file=$repo/google-home/.env.local $repo/google-home/voice-timer-service.mjs --live
Restart=on-failure
RestartSec=10s
RestartPreventExitStatus=75
TimeoutStopSec=120
UMask=0077
NoNewPrivileges=true
MemoryMax=256M
TasksMax=32
[Install]
WantedBy=default.target
EOF
dest="$units/asobu-voice-timer.service"
if [[ -e "$dest" || -L "$dest" ]]; then
 [[ -f "$dest" && ! -L "$dest" && -O "$dest" ]] && cmp -s "$tmp" "$dest" || { echo 'Existing unit differs; review manually.' >&2; exit 1; }
else
 chmod 600 "$tmp"; mv -T -- "$tmp" "$dest"
fi
systemctl --user daemon-reload
echo 'VOICE TIMER UNIT REGISTERED (NOT ENABLED OR STARTED)'
