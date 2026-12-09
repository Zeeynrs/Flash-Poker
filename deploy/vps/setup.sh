#!/usr/bin/env bash
# Flash Poker: one-shot setup for a fresh Ubuntu/Debian VPS (Azure, or any provider; run with sudo).
#
#   curl -fsSL https://raw.githubusercontent.com/Zeeynrs/Flash-Poker/main/deploy/vps/setup.sh -o setup.sh
#   sudo bash setup.sh
#
# Installs Node 22, the game (as a systemd service), Caddy (HTTPS + WebSocket proxy), a firewall
# and fail2ban. Running it again later updates the game to the latest commit on main.
#
# Settings (environment variables, all optional; you are asked for the missing ones):
#   DOMAIN=poker.tamsy.my.id     domain whose DNS A record points to this VPS
#   ADMIN_PASSWORD=...           password for the diamond test panel (min. 8 characters)
#   SSH_PASSWORD_LOGIN=yes|no    allow SSH login with a password (asked if not set)
set -euo pipefail

REPO_URL="https://github.com/Zeeynrs/Flash-Poker.git"
APP_DIR="/opt/flash-poker"
APP_USER="flashpoker"
ENV_FILE="/etc/flash-poker.env"
SERVICE="flash-poker"
PORT="3000"

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mGagal: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "jalankan sebagai root: sudo bash setup.sh"
command -v apt-get >/dev/null || die "skrip ini untuk Ubuntu/Debian (apt)."
export DEBIAN_FRONTEND=noninteractive

# ------------------------------------------------------------------ questions
first_install=1
[ -f "$ENV_FILE" ] && first_install=0

if [ -z "${DOMAIN:-}" ]; then
  if [ -f /etc/caddy/Caddyfile ] && grep -q "flash-poker" /etc/caddy/Caddyfile; then
    DOMAIN="$(awk '/# flash-poker/{getline; print $1; exit}' /etc/caddy/Caddyfile)"
  fi
  if [ -z "${DOMAIN:-}" ]; then
    read -rp "Domain untuk game [poker.tamsy.my.id]: " DOMAIN
    DOMAIN="${DOMAIN:-poker.tamsy.my.id}"
  fi
fi

if [ "$first_install" -eq 1 ] && [ -z "${ADMIN_PASSWORD:-}" ]; then
  while :; do
    read -rsp "Kata sandi panel admin (min. 8 karakter): " ADMIN_PASSWORD; echo
    [ "${#ADMIN_PASSWORD}" -ge 8 ] && break
    echo "Terlalu pendek, coba lagi."
  done
fi

if [ -z "${SSH_PASSWORD_LOGIN:-}" ] && [ "$first_install" -eq 1 ]; then
  read -rp "Izinkan login SSH dengan kata sandi? (y/N): " ans
  case "$ans" in [yY]*) SSH_PASSWORD_LOGIN=yes ;; *) SSH_PASSWORD_LOGIN=no ;; esac
fi

# ------------------------------------------------------------------ swap
# Small VMs (e.g. Azure B1s, 1 GB RAM) can run out of memory while building; add 2 GB of swap.
mem_mb="$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)"
if [ "$mem_mb" -lt 2000 ] && [ -z "$(swapon --show --noheadings)" ]; then
  say "RAM ${mem_mb} MB: menambah swap 2 GB untuk build"
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# ------------------------------------------------------------------ packages
say "Memasang paket dasar"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg ufw fail2ban debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  say "Memasang Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null; then
  say "Memasang Caddy (HTTPS otomatis)"
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

# ------------------------------------------------------------------ app
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"

git config --global --add safe.directory "$APP_DIR" 2>/dev/null || true
if [ -d "$APP_DIR/.git" ]; then
  say "Memperbarui kode ke versi terbaru"
  git -C "$APP_DIR" fetch --quiet origin main
  git -C "$APP_DIR" reset --quiet --hard origin/main
else
  say "Mengunduh kode game"
  rm -rf "$APP_DIR"
  git clone --quiet --depth 1 "$REPO_URL" "$APP_DIR"
fi

say "Build game (1-3 menit)"
cd "$APP_DIR"
npm ci --no-audit --no-fund
npm run build
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

if [ "$first_install" -eq 1 ]; then
  umask 077
  printf 'PORT=%s\nNODE_ENV=production\nADMIN_PASSWORD=%s\n' "$PORT" "$ADMIN_PASSWORD" > "$ENV_FILE"
  umask 022
elif [ -n "${ADMIN_PASSWORD:-}" ]; then
  # Replace the password without sed, so any character in it is safe.
  { grep -v '^ADMIN_PASSWORD=' "$ENV_FILE"; printf 'ADMIN_PASSWORD=%s\n' "$ADMIN_PASSWORD"; } > "$ENV_FILE.new"
  mv "$ENV_FILE.new" "$ENV_FILE"
fi
chmod 600 "$ENV_FILE"

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=Flash Poker game server
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=/usr/bin/node server/dist/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --quiet "$SERVICE"
systemctl restart "$SERVICE"

# ------------------------------------------------------------------ https proxy
say "Mengatur Caddy untuk $DOMAIN"
cat > /etc/caddy/Caddyfile <<EOF
# flash-poker
$DOMAIN {
	encode gzip zstd
	reverse_proxy 127.0.0.1:$PORT
}
EOF
caddy validate --config /etc/caddy/Caddyfile >/dev/null
systemctl enable --quiet caddy
systemctl reload caddy 2>/dev/null || systemctl restart caddy

# ------------------------------------------------------------------ security
say "Firewall & fail2ban"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
systemctl enable --now --quiet fail2ban

if [ "${SSH_PASSWORD_LOGIN:-}" = "yes" ]; then
  say "Mengizinkan login SSH dengan kata sandi"
  conf=/etc/ssh/sshd_config.d/10-password-login.conf
  # Cloud images often switch passwords off in another drop-in; this one sorts first and wins.
  # Only password login for normal users (e.g. azureuser); root login stays as the image set it.
  printf 'PasswordAuthentication yes\nKbdInteractiveAuthentication yes\n' > "$conf"
  if ! sshd -t; then rm -f "$conf"; die "konfigurasi SSH tidak valid, perubahan dibatalkan."; fi
  systemctl restart ssh 2>/dev/null || systemctl restart sshd
  echo "Pastikan akunmu punya kata sandi kuat: jalankan  sudo passwd ${SUDO_USER:-namauser}  bila belum."
elif [ "${SSH_PASSWORD_LOGIN:-}" = "no" ]; then
  rm -f /etc/ssh/sshd_config.d/10-password-login.conf
fi

# ------------------------------------------------------------------ check
say "Memeriksa"
for _ in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && break
  sleep 1
done
if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "Server game: jalan (port $PORT)"
else
  journalctl -u "$SERVICE" -n 30 --no-pager || true
  die "server game tidak merespons, lihat log di atas."
fi

ip4="$(curl -fsS -4 https://api.ipify.org 2>/dev/null || true)"
dns="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}')"
if [ -n "$ip4" ] && [ "$dns" != "$ip4" ]; then
  printf '\n\033[1;33mPerhatian:\033[0m DNS %s mengarah ke %s, tapi IP VPS ini %s.\n' "$DOMAIN" "${dns:-(belum ada)}" "$ip4"
  echo "Ubah A record $DOMAIN ke $ip4 di pengaturan DNS domainmu. HTTPS aktif otomatis setelah DNS benar."
fi
echo "Azure: pastikan port 80 dan 443 dibuka di Network Security Group VM (Networking > Add inbound port rule)."
echo "       Tanpa itu, HTTPS tidak bisa dibuat dan situs tidak bisa diakses dari luar."

say "Selesai! Buka https://$DOMAIN  (panel admin: https://$DOMAIN/?admin)"
echo "Update nanti: jalankan lagi  sudo bash setup.sh"
echo "Log server:   journalctl -u $SERVICE -f"
