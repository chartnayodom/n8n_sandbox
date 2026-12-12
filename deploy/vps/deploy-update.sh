#!/usr/bin/env bash
# อัปเดตเว็บ AutoMail บน VPS เป็นเวอร์ชันในแพ็กเกจ tar (รันบน VPS ในฐานะ root)
#   bash deploy-update.sh /root/automail-deploy-<commit>.tar
# ทำ: ปิด workflow 01 → รอเปลี่ยนชื่อแท็บ → backup → แตกไฟล์ → build image เว็บ
#     → ตรวจ .env กับชีต (ไม่ผ่าน = หยุด container เดิมยังรันอยู่) → สลับ container เว็บ
# ไม่ทำ: อัปเดต workflow ใน n8n (ทำผ่านหน้าจอ n8n เพราะต้องเลือก credential)
set -euo pipefail
TAR=${1:?ระบุไฟล์ tar}
STAMP=$(date +%Y%m%d-%H%M%S)
step() { printf '\n=== %s ===\n' "$*"; }
die() { printf '\n❌ หยุด: %s\n' "$*"; exit 1; }
n8nc() { docker exec -u node n8n_auto_email n8n "$@" 2>/dev/null | grep '|' || true; }

[ -f "$TAR" ] || die "ไม่พบ $TAR"
DIR=$(docker inspect automail_web --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' 2>/dev/null || true)
[ -d "$DIR" ] || DIR=/opt/automail-insurance/AutoMail_Insurance_Dev_Handoff/n8n_sandbox-main
[ -f "$DIR/docker-compose.yml" ] && [ -f "$DIR/sheets-app/server/.env" ] || die "ไม่พบโฟลเดอร์โปรเจกต์ ($DIR)"
cd "$DIR"
echo "โฟลเดอร์โปรเจกต์: $DIR"

step "1/6 ปิด workflow 01 (Outbound) — กันส่งอีเมลแจ้งเตือนจำนวนมากก่อน migration"
n8nc list:workflow
for id in $(n8nc list:workflow | grep -i 'outbound' | cut -d'|' -f1); do
  docker exec -u node n8n_auto_email n8n unpublish:workflow --id="$id" >/dev/null 2>&1 || die "ปิด workflow $id ไม่สำเร็จ"
  echo "ปิด $id แล้ว"
done
docker restart n8n_auto_email >/dev/null
sleep 20
ACTIVE=$(n8nc list:workflow --active=true)
echo "Active หลังรีสตาร์ท n8n: ${ACTIVE:-(ไม่มี)}"
if echo "$ACTIVE" | grep -qi outbound; then die "workflow 01 ยัง Active — ปิดในหน้าจอ n8n แล้วรันสคริปต์ใหม่"; fi

step "2/6 ชื่อแท็บลูกค้าในชีต"
echo "ถ้ายังไม่ได้ทำ: เปลี่ยนชื่อแท็บ Master_Data{} เป็น Master_Data ใน Google Sheet ตอนนี้"
read -r -p "เสร็จแล้วกด Enter " _ < /dev/tty

step "3/6 Backup"
EXTRA=""; [ -d deploy ] && EXTRA="deploy"; [ -f Dockerfile ] && EXTRA="$EXTRA Dockerfile"
tar czf "/root/automail-backup-$STAMP.tgz" --exclude=node_modules sheets-app workflows docker-compose.yml $EXTRA
install -m 600 sheets-app/server/.env "/root/server.env.bak-$STAMP"
echo "/root/automail-backup-$STAMP.tgz  และ  /root/server.env.bak-$STAMP"

step "4/6 แตกไฟล์ใหม่ + SHEET_NAME=Master_Data"
tar xf "$TAR" -C "$DIR"
ENVF=sheets-app/server/.env
if grep -q '^SHEET_NAME=' "$ENVF"; then sed -i 's/^SHEET_NAME=.*/SHEET_NAME=Master_Data/' "$ENVF"; else printf '\nSHEET_NAME=Master_Data\n' >> "$ENVF"; fi

step "5/6 build image เว็บ + ตรวจ .env กับชีต (เว็บเดิมยังรันอยู่)"
docker compose build web
CHECK=$(docker compose run --rm --no-deps -T web node - < deploy/vps/check-env.js 2>&1 || true)
echo "$CHECK"
ROLLBACK="tar xzf /root/automail-backup-$STAMP.tgz -C $DIR && cp /root/server.env.bak-$STAMP $DIR/$ENVF"
if echo "$CHECK" | grep -q '❌'; then die "ตรวจไม่ผ่าน (ดู ❌ ด้านบน) — เว็บเดิมยังรันอยู่ ย้อนไฟล์ได้ด้วย: $ROLLBACK"; fi
echo "$CHECK" | grep -q 'แถว 1 มีครบ' || die "ตรวจหัวคอลัมน์ไม่ได้ — ย้อนไฟล์ได้ด้วย: $ROLLBACK"

step "6/6 สลับ container เว็บ"
docker compose up -d --no-deps web
PORT=$(grep -E '^WEB_PORT=' .env 2>/dev/null | cut -d= -f2 || true); PORT=${PORT:-5000}
for _ in $(seq 1 30); do curl -fs "http://127.0.0.1:$PORT/api/status" >/dev/null && break; sleep 2; done
echo "status: $(curl -s "http://127.0.0.1:$PORT/api/status")"
docker logs automail_web 2>&1 | tail -20 | grep -E 'Master Data|LIVE|⚠️' || true

cat <<EOF

✅ เว็บอัปเดตแล้ว — workflow 01 ปิดอยู่ (ห้ามเปิดจนกว่าจะทำ migration)
ถ้าเว็บมีปัญหา ย้อนกลับ: $ROLLBACK && cd $DIR && docker compose up -d --build --no-deps web
ขั้นต่อไป: อัปเดต workflow 01 และ 02 ผ่านหน้าจอ n8n
EOF
