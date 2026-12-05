#!/bin/bash
# Pasang rilis serum78.com di VPS. Dijalankan sebagai root oleh deploy.ps1:
#   ssh root@145.79.15.238 bash -s -- /root/serum78-<ts>.tar.gz < remote-deploy.sh
# Idempoten: aman diulang. storage/ (basis data) dan .well-known/ tidak pernah disentuh.
set -euo pipefail

TARBALL="${1:?Pemakaian: remote-deploy.sh <berkas.tar.gz>}"
SITE=/var/www/serum78.com
TS=$(date +%Y%m%d-%H%M%S)
STAGE=/root/_stage-serum78-$TS
BACKUP=/root/_backup-serum78-$TS
DIRS="public app src build docs deploy"
FILES="package.json README.md"

echo "== 1. Ekstrak rilis ke $STAGE"
mkdir -p "$STAGE" "$BACKUP"
tar -xzf "$TARBALL" -C "$STAGE"
test -f "$STAGE/public/index.html" || { echo "public/index.html tidak ada di rilis"; exit 1; }
test -f "$STAGE/app/server.mjs" || { echo "app/server.mjs tidak ada di rilis"; exit 1; }
test -f "$STAGE/app/views/shell.html" || { echo "app/views/shell.html tidak ada (jalankan build)"; exit 1; }
node --check "$STAGE/app/server.mjs"

echo "== 2. Cadangkan versi berjalan ke $BACKUP"
for d in $DIRS $FILES; do [ -e "$SITE/$d" ] && cp -a "$SITE/$d" "$BACKUP/"; done
# Basis data dicadangkan dengan kode yang sedang berjalan SEBELUM rilis baru dimulai (rilis baru bisa menjalankan migrasi
# skema). Bila basis data ada tetapi cadangannya gagal, deploy berhenti di sini — belum ada direktori yang ditukar.
# Lewati dengan sengaja hanya lewat: deploy\deploy.ps1 -LewatiCadanganDb (meneruskan LEWATI_CADANGAN_DB=1).
DB="$SITE/storage/serum78.db"
if [ -f "$DB" ] && [ -f "$SITE/app/cli.mjs" ]; then
  install -d -o serum78 -g serum78 -m 700 "$SITE/storage/cadangan"
  if runuser -u serum78 -- env DB_PATH="$DB" /usr/bin/node --no-warnings=ExperimentalWarning "$SITE/app/cli.mjs" cadangkan --ke "$SITE/storage/cadangan/pra-deploy-$TS.db" </dev/null; then
    echo "   basis data dicadangkan: storage/cadangan/pra-deploy-$TS.db"
  elif [ "${LEWATI_CADANGAN_DB:-0}" = 1 ]; then
    echo "!! Cadangan basis data GAGAL — deploy tetap dilanjutkan karena LEWATI_CADANGAN_DB=1"
  else
    echo "!! Cadangan basis data gagal (lihat galat di atas). Deploy dihentikan sebelum rilis ditukar; situs tetap memakai versi lama."
    echo "!! Perbaiki penyebabnya, atau bila memang disengaja ulangi dengan: deploy\\deploy.ps1 -LewatiCadanganDb"
    rm -rf "$STAGE"
    exit 1
  fi
else
  echo "   (belum ada basis data — cadangan dilewati)"
fi
[ -f /etc/nginx/sites-available/serum78.com.conf ] && cp -a /etc/nginx/sites-available/serum78.com.conf "$BACKUP/nginx-serum78.com.conf"
[ -f /etc/systemd/system/serum78-app.service ] && cp -a /etc/systemd/system/serum78-app.service "$BACKUP/"

echo "== 3. User layanan & storage"
id -u serum78 >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin serum78
install -d -o serum78 -g serum78 -m 700 "$SITE/storage" "$SITE/storage/cadangan"
chown root:root "$SITE"
chmod 755 "$SITE"

echo "== 4. Tukar rilis"
for d in $DIRS; do
  rm -rf "$SITE/$d.lama"
  [ -e "$SITE/$d" ] && mv "$SITE/$d" "$SITE/$d.lama"
  mv "$STAGE/$d" "$SITE/$d"
done
for f in $FILES; do install -m 644 -o root -g root "$STAGE/$f" "$SITE/$f"; done
for d in $DIRS; do
  chown -R root:root "$SITE/$d"
  chmod -R u=rwX,go=rX "$SITE/$d"
done

echo "== 5. systemd"
install -m 644 "$SITE/deploy/serum78-app.service" /etc/systemd/system/serum78-app.service
systemctl daemon-reload
systemctl enable serum78-app >/dev/null 2>&1 || true
systemctl restart serum78-app

echo "== 6. nginx"
install -m 644 "$SITE/deploy/nginx/serum78-headers.conf" /etc/nginx/snippets/serum78-headers.conf
install -m 644 "$SITE/deploy/nginx/serum78-limit.conf" /etc/nginx/conf.d/serum78-limit.conf
install -m 644 "$SITE/deploy/nginx/serum78.com.conf" /etc/nginx/sites-available/serum78.com.conf
ln -sf /etc/nginx/sites-available/serum78.com.conf /etc/nginx/sites-enabled/serum78.com.conf
if nginx -t; then
  systemctl reload nginx
else
  echo "!! nginx -t gagal — mengembalikan konfigurasi lama"
  if [ -f "$BACKUP/nginx-serum78.com.conf" ]; then cp -a "$BACKUP/nginx-serum78.com.conf" /etc/nginx/sites-available/serum78.com.conf; fi
  rm -f /etc/nginx/conf.d/serum78-limit.conf
  nginx -t && systemctl reload nginx
  exit 1
fi

echo "== 7. Cadangan harian basis data (cron)"
cat > /etc/cron.d/serum78-cadangan <<'CRON'
# Cadangan harian basis data aplikasi serum78.com (02.30 WIB), disimpan 14 hari.
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Keluaran dicatat ke cadangan.log; cadangan lama hanya dihapus bila cadangan hari ini berhasil.
30 19 * * * root runuser -u serum78 -- env DB_PATH=/var/www/serum78.com/storage/serum78.db /usr/bin/node --no-warnings=ExperimentalWarning /var/www/serum78.com/app/cli.mjs cadangkan --ke /var/www/serum78.com/storage/cadangan/serum78-$(date +\%F).db >>/var/www/serum78.com/storage/cadangan/cadangan.log 2>&1 && find /var/www/serum78.com/storage/cadangan -name 'serum78-*.db' -mtime +14 -delete
CRON
chmod 644 /etc/cron.d/serum78-cadangan

echo "== 8. Cek kesehatan"
ok=0
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3078/api/kesehatan >/dev/null 2>&1; then ok=1; break; fi
  sleep 0.5
done
if [ "$ok" != 1 ]; then
  echo "!! aplikasi tidak menjawab /api/kesehatan"
  journalctl -u serum78-app -n 40 --no-pager || true
  exit 1
fi
echo "aplikasi: $(curl -fsS http://127.0.0.1:3078/api/kesehatan)"
for u in / /pangan/padi/ /opt/ /peta-potensi/ /aplikasi/ /api/petani/ringkas /data/komoditas.json /data/potensi.json /sitemap.xml; do
  printf '%-24s %s\n' "$u" "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: serum78.com' "http://127.0.0.1$u")"
done

echo "== 9. Bersih-bersih"
for d in $DIRS; do rm -rf "$SITE/$d.lama"; done
find "$SITE/storage/cadangan" -name 'pra-deploy-*.db' -mtime +30 -delete 2>/dev/null || true
rm -rf "$STAGE" "$TARBALL"
echo "SELESAI. Cadangan versi sebelumnya: $BACKUP"
