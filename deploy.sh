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

# Mevcut nginx'e yalnız bu alan adı için TEK bir dosya ekler; başka hiçbir ayara dokunmaz.
nginx_ayarla() {
  local dosya bag="" crt="" key="" c k yedek=""
  adim "nginx ayarlanıyor"
  if grep -q 'sites-enabled' /etc/nginx/nginx.conf; then
    dosya="/etc/nginx/sites-available/$PROJE.conf"; bag="/etc/nginx/sites-enabled/$PROJE.conf"
  else
    dosya="/etc/nginx/conf.d/$PROJE.conf"
  fi
  $KOK nginx -t >/dev/null 2>&1 || dur "nginx'in mevcut ayarı zaten hatalı; hiçbir şey eklenmedi ('sudo nginx -t' ile bakın)."

  # Sunucudaki sertifikalardan bu alan adını kapsayanı bulur.
  while read -r c k; do
    if $KOK openssl x509 -in "$c" -noout -checkhost "$ALAN" 2>/dev/null | grep -q 'does match'; then crt="$c"; key="$k"; break; fi
  done < <($KOK nginx -T 2>/dev/null | sed 's/#.*//' | tr '{};' '\n\n\n' | awk '
    $1=="ssl_certificate"     { c=$2 }
    $1=="ssl_certificate_key" { k=$2 }
    c!="" && k!="" { print c, k; c=""; k="" }')
  [[ -n "$crt" ]] || dur "nginx'te $ALAN adresini kapsayan bir sertifika yok. Cloudflare Origin ya da certbot sertifikası gerekli."
  echo "Sertifika: $crt"

  if $KOK test -f "$dosya"; then yedek="$(mktemp)"; $KOK cat "$dosya" > "$yedek"; fi
  $KOK tee "$dosya" >/dev/null <<NGINX
# Yeni yıl sitesi. deploy.sh yazar; elle değişiklik bir sonraki kurulumda silinir.
server {
    listen 80;
    listen [::]:80;
    server_name $ALAN;
    return 301 https://\$host\$request_uri;
}
server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $ALAN;

    ssl_certificate     $crt;
    ssl_certificate_key $key;
    client_max_body_size 3m;
    add_header Strict-Transport-Security "max-age=31536000" always;

    location / {
        proxy_pass http://127.0.0.1:2027;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}
NGINX
  [[ -z "$bag" ]] || $KOK ln -sfn "$dosya" "$bag"

  if ! $KOK nginx -t; then
    if [[ -n "$yedek" ]]; then $KOK cp "$yedek" "$dosya"; else $KOK rm -f "$dosya" ${bag:+"$bag"}; fi
    dur "Yeni nginx ayarı geçmedi; geri alındı. Diğer siteler etkilenmedi."
  fi
  $KOK nginx -s reload
  [[ -z "$yedek" ]] || rm -f "$yedek"
}

# ---------- Sunucuda çalışan bölüm ----------
if [[ "${1:-}" == "--sunucu" ]]; then
  cd "$(dirname "$0")"
  # Bu iki dosya GitHub'da yoktur; kendi bilgisayarınızdan kopyalanır.
  { [[ -f .env ]] && grep -qE '^BREVO_API_KEY=.+' .env; } || dur ".env yok ya da içinde BREVO_API_KEY boş."
  [[ -f icerik/veri.js ]] || dur "icerik/veri.js yok. Kendi bilgisayarınızdan: scp icerik/veri.js $(whoami)@SUNUCU_IP:$PWD/icerik/veri.js"
  if grep -q 'ORNEK-' icerik/veri.js; then dur "icerik/veri.js içinde örnek indirim kodu (ORNEK-) var."; fi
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

  command -v nginx >/dev/null 2>&1 || $KOK sh -c 'command -v nginx' >/dev/null || dur "Sunucuda nginx bulunamadı."

  adim "Uygulama kuruluyor"
  if ! $DOCKER compose -p "$PROJE" up -d --build --wait --wait-timeout 180; then
    $DOCKER compose -p "$PROJE" logs --tail 40
    dur "Uygulama başlatılamadı. 2027 portu dolu olabilir."
  fi
  $DOCKER compose -p "$PROJE" ps
  nginx_ayarla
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
dur "Kurulum yapıldı ama https://$ALAN açılmıyor. Cloudflare'deki DNS kaydını kontrol edin."
