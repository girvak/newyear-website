#!/usr/bin/env bash
# Siteyi yayın sunucusuna kurar ya da günceller.
#
#   İlk kez:    ./deploy.sh kullanici@sunucu-ip
#   Sonrasında: ./deploy.sh
#
# Sunucudaki kişi listesi Docker biriminde durur; güncelleme ona dokunmaz.
set -euo pipefail

ALAN="happynewyear.girisimcilikvakfi.org"
KLASOR="yeniyil"            # sunucuda, kullanıcının ev klasöründe
PROJE="yeniyil"             # Docker proje adı; değişirse kişi listesi birimi de değişir

dur()  { printf '\nHATA: %s\n' "$*" >&2; exit 1; }
adim() { printf '\n==> %s\n' "$*"; }
onay() { local c; read -r -p "$1 [e/H] " c; [[ "$c" == [eE] ]]; }

# ---------- Sunucuda çalışan bölüm ----------
if [[ "${1:-}" == "--sunucu" ]]; then
  cd "$(dirname "$0")"
  chmod 600 .env

  KOK=""; [[ $(id -u) -eq 0 ]] || KOK="sudo"
  if ! command -v docker >/dev/null 2>&1; then
    onay "Sunucuda Docker yok. get.docker.com betiğiyle kurulsun mu?" || dur "Docker kurulmadan devam edilemez."
    command -v curl >/dev/null 2>&1 || dur "Sunucuda curl yok."
    curl -fsSL https://get.docker.com -o /tmp/get-docker.sh
    $KOK sh /tmp/get-docker.sh
    rm -f /tmp/get-docker.sh
  fi
  DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="$KOK docker"
  $DOCKER compose version >/dev/null 2>&1 || dur "Sunucuda 'docker compose' eklentisi yok."

  adim "Kuruluyor"
  if ! $DOCKER compose -p "$PROJE" up -d --build --wait --wait-timeout 180; then
    $DOCKER compose -p "$PROJE" logs --tail 40
    dur "Kurulum tamamlanamadı. 80 ve 443 portlarını başka bir program (nginx, apache) kullanıyor olabilir."
  fi
  # Caddyfile değiştiyse yeniden okunsun.
  $DOCKER compose -p "$PROJE" restart caddy >/dev/null
  $DOCKER compose -p "$PROJE" ps
  exit 0
fi

# ---------- Bu bilgisayarda çalışan bölüm ----------
cd "$(dirname "$0")"

HEDEF="${1:-$(cat .deploy-hedef 2>/dev/null || true)}"
[[ -n "$HEDEF" ]] || dur "Sunucuyu belirtin: ./deploy.sh kullanici@sunucu-ip"
[[ "$HEDEF" =~ ^[A-Za-z0-9._-]+(@[A-Za-z0-9._-]+)?$ ]] || dur "Sunucu 'kullanici@adres' biçiminde olmalı."

adim "Yerel kontroller"
for k in ssh rsync curl; do command -v "$k" >/dev/null || dur "'$k' bulunamadı."; done
[[ -f .env ]] || dur ".env dosyası yok."
grep -qE '^BREVO_API_KEY=.+' .env || dur ".env içinde BREVO_API_KEY boş."
if grep -q 'ORNEK-' icerik/veri.js; then dur "icerik/veri.js içinde örnek indirim kodu (ORNEK-) var."; fi
if command -v node >/dev/null; then
  for f in server.mjs lib/*.mjs public/uygulama.js yonetim/yonetim.js icerik/veri.js; do
    node --check "$f" || dur "$f dosyasında yazım hatası var."
  done
fi

IP="$(dig +short "$ALAN" 2>/dev/null | tail -n1 || true)"
if [[ -z "$IP" ]]; then
  echo "UYARI: $ALAN için DNS kaydı yok. Sunucuyu gösteren bir A kaydı eklenmeden site açılmaz."
  onay "Yine de kurulsun mu?" || exit 1
else
  echo "$ALAN -> $IP"
fi

echo
echo "Hedef sunucu: $HEDEF"
echo "Site:         https://$ALAN"
onay "Yayına kurulsun mu?" || exit 1

adim "Dosyalar gönderiliyor"
# Klasör başka bir işe aitse üzerine yazılmaz.
ssh "$HEDEF" "mkdir -p $KLASOR && { [ -f $KLASOR/compose.yaml ] || [ -z \"\$(ls -A $KLASOR)\" ]; }" \
  || dur "Sunucuya bağlanılamadı ya da sunucudaki '$KLASOR' klasörü başka dosyalarla dolu."
rsync -az --delete \
  --exclude '/data' --exclude '/.env' --exclude '.DS_Store' --exclude '/.deploy-hedef' --exclude '/yeniyil-hediye' \
  ./ "$HEDEF:$KLASOR/"
# .env gizlidir: ayrı ve yalnız sahibinin okuyacağı izinle gider.
ssh "$HEDEF" "umask 077 && cat > $KLASOR/.env" < .env
echo "$HEDEF" > .deploy-hedef

ssh -t "$HEDEF" "bash $KLASOR/deploy.sh --sunucu"

adim "Site kontrol ediliyor"
for i in $(seq 1 24); do
  if curl -fsS -m 10 -o /dev/null "https://$ALAN/" 2>/dev/null; then
    printf '\nYayında: https://%s\nPanel:   https://%s/yonetim\n' "$ALAN" "$ALAN"
    exit 0
  fi
  sleep 5
done
dur "Kurulum yapıldı ama https://$ALAN açılmıyor. DNS kaydını ve sunucuda 80/443 portlarının açık olduğunu kontrol edin."
