# 11 · Deploy ขึ้น VPS ผ่าน SSH (ขั้นตอนที่ใช้จริง)

> ใช้ขั้นตอนนี้กับ production ปัจจุบัน ไม่ใช้ Jenkins (Jenkinsfile มีอยู่ แต่ VPS ไม่ได้ต่อกับ Jenkins)
> deploy ล่าสุด: **9 ธ.ค. 2569** จาก commit `e478f86` (branch `feat/more-requirements`) ด้วย `deploy/vps/deploy-update.sh`

## ข้อมูล server

| รายการ | ค่า |
|---|---|
| Host / IP / พอร์ต SSH | ดู [`docs/sessions/2026-11-12-vps-setup.md`](../docs/sessions/2026-11-12-vps-setup.md) หัวข้อ 1 (SSH พอร์ตไม่ใช่ 22, login `root` ด้วยรหัสผ่าน) |
| โดเมน | `https://automail.myaiaplan.com` (Caddy บน host → `127.0.0.1:5000`) |
| โฟลเดอร์โปรเจกต์ | `/opt/automail-insurance/AutoMail_Insurance_Dev_Handoff/n8n_sandbox-main` — **มาจาก zip ไม่ใช่ git clone** (`git pull` ไม่ได้ ต้องอัปโหลดไฟล์) |
| Containers | `automail_web` (เว็บ, image `automail-insurance-web`) · `n8n_auto_email` (n8n 2.8.4) |
| `.env` เว็บ | `sheets-app/server/.env` บน server: `SPREADSHEET_ID` = ไฟล์ **"Integrate Data"** (เปลี่ยนจาก "automail_test" เมื่อ 9 ธ.ค.), `SHEET_NAME=Master_Data` |
| `.env` ราก | `N8N_ENCRYPTION_KEY` ฯลฯ — ห้ามเปลี่ยน (credential ใน n8n จะเปิดไม่ได้) |
| n8n editor | ไม่เปิดสู่ภายนอก — เข้าผ่าน SSH tunnel (ด้านล่าง) |
| Workflow บน server | สร้างผ่านหน้าจอ → **id ไม่ตรงกับไฟล์ใน repo** (`oHapMbjBzD0EFi8Z`, `TIxgSiqX2tatiF8S`) |
| เว็บอื่นบนเครื่องเดียวกัน | `myaiaplan.com` (`/etc/caddy/sites/myaiaplan.caddy`) — **ห้ามแตะ** |

## สถานะ server ล่าสุด (9 ธ.ค. 2569)

- เว็บ: เวอร์ชันใหม่ (Our Customers, Broadcast, ทำสัญญาแล้ว, Forward Route) อ่านไฟล์ Integrate Data · `/api/status` = `live`
- **Workflow 01 ปิดอยู่** (สคริปต์ deploy ปิดด้วย `n8n unpublish:workflow`) — ห้ามเปิดจนกว่าจะทำ migration ([10](10-status-and-roadmap.md))
- Workflow 01/02 บน server: **ยังไม่ยืนยัน** ว่าอัปเดตเป็นเวอร์ชันใหม่ผ่านหน้าจอ n8n แล้ว — ถ้ายังไม่ได้ทำ WF02 บน server ยังเป็นเวอร์ชันเก่าที่อ่านไฟล์ automail_test (ดูขั้น C)
- Backup ก่อน deploy ครั้งแรก (ใช้ย้อนกลับ): `/root/automail-backup-20261208-172841.tgz`, `/root/server.env.bak-20261208-172841`
- Login เว็บใช้อีเมลอย่างเดียว ไม่มี basic_auth — เจ้าของโปรเจกต์ตัดสินใจรับความเสี่ยงนี้ (issue [I-01](12-known-issues.md))

## ขั้น A — สร้างแพ็กเกจบนเครื่องพัฒนา

```bash
# รันเทสต์ก่อนทุกครั้ง
node sheets-app/server/googleSheets.check.js
node scripts/workflow-tests/a2_test.js workflows/R3pXov64UiK0AkDL.json workflows/AutoMailOutbound.json
(cd sheets-app/client && npm run lint && npm run build)

# แพ็กเกจจาก commit ปัจจุบัน (ไม่มี .env / node_modules / ภาพ เพราะไม่อยู่ใน git)
git archive --format=tar -o automail-deploy-$(git rev-parse --short HEAD).tar HEAD \
  sheets-app workflows/AutoMailOutbound.json workflows/R3pXov64UiK0AkDL.json docker-compose.yml Dockerfile deploy
```
- `.gitattributes` บังคับ `*.sh` เป็น LF — ถ้าสคริปต์ในแพ็กเกจเป็น CRLF bash บน server จะรันไม่ได้
- เฉพาะไฟล์ที่ commit แล้วเท่านั้นที่เข้าแพ็กเกจ

## ขั้น B — อัปโหลดและรันสคริปต์ deploy (เว็บ)

จาก PowerShell / terminal บนเครื่องพัฒนา (ใส่รหัสผ่าน root 2 ครั้ง):
```powershell
scp -P <SSH_PORT> automail-deploy-<commit>.tar root@<VPS_HOST>:/root/
ssh -t -p <SSH_PORT> root@<VPS_HOST> "tar -xOf /root/automail-deploy-<commit>.tar deploy/vps/deploy-update.sh > /root/automail-deploy.sh && bash /root/automail-deploy.sh /root/automail-deploy-<commit>.tar"
```

`deploy/vps/deploy-update.sh` ทำตามลำดับ (หยุดทันทีเมื่อมีขั้นไหนพัง — `set -euo pipefail`):

| ขั้น | ทำอะไร | หยุดเมื่อ |
|---|---|---|
| 1 | หา workflow ที่ชื่อมี "outbound" → `n8n unpublish:workflow` → restart n8n | ยัง Active อยู่หลัง restart |
| 2 | **รอผู้ใช้กด Enter** (ไว้แก้ชื่อแท็บในชีต / ตรวจความพร้อม) | — |
| 3 | backup `sheets-app workflows docker-compose.yml Dockerfile deploy` → `/root/automail-backup-<เวลา>.tgz` + `.env` → `/root/server.env.bak-<เวลา>` | — |
| 4 | แตกแพ็กเกจทับโฟลเดอร์โปรเจกต์ (`.env` ไม่ถูกทับ) + ตั้ง `SHEET_NAME=Master_Data` | — |
| 5 | `docker compose build web` แล้วรัน `deploy/vps/check-env.js` ใน container ชั่วคราว (ใช้ `.env` จริงของ server) | เจอ ❌ — **เว็บเดิมยังรันอยู่** สคริปต์พิมพ์คำสั่งย้อนไฟล์ให้ |
| 6 | `docker compose up -d --no-deps web` → รอ `/api/status` → แสดง log `📄 Master Data` | — |

`check-env.js` (อ่านอย่างเดียว ไม่พิมพ์ค่าลับ) ตรวจ: ค่าจำเป็นใน `.env`, ไฟล์/แท็บที่ชี้, หัวคอลัมน์ 19 คอลัมน์ที่โค้ดใช้, แท็บ `config`/`Email_Logs`, จำนวน `USER_ACCESS`/`FORWARD_ROUTE` — รันเดี่ยวได้: `docker exec -i automail_web node - < deploy/vps/check-env.js`

⚠️ รันสคริปต์ซ้ำจะสร้าง backup ใหม่ที่มีไฟล์เวอร์ชันใหม่ปนแล้ว — ถ้าจะย้อนไปก่อน deploy ใช้ backup ชุดแรก

## ขั้น C — อัปเดต workflow ใน n8n บน server (ผ่านหน้าจอเท่านั้น)

**ห้ามใช้ `n8n import:workflow` บน server** — id ในไฟล์ (`AutoMailOutbound`, `R3pXov64UiK0AkDL`) ≠ id บน server → จะได้ workflow ซ้ำ 2 ชุดที่อ่านชีตเดียวกัน (ส่งอีเมลซ้ำ)

1. เปิด tunnel แล้วเปิดค้างไว้: `ssh -p <SSH_PORT> -L 6767:127.0.0.1:5678 root@<VPS_HOST>` → เข้า http://127.0.0.1:6767 (ใช้ 127.0.0.1 แยก cookie จาก n8n local ที่ localhost:5678)
2. เปิด workflow 01 เดิม → Ctrl+A → Delete → เมนู `…` → **Import from File** → `workflows/AutoMailOutbound.json` → ทุก node ที่ขึ้นเตือน: เลือก credential (Google Service Account / SMTP) → **Save** · **ห้าม Publish**
3. ทำแบบเดียวกันกับ workflow 02 ด้วย `workflows/R3pXov64UiK0AkDL.json` (credential: Google Service Account, SMTP, IMAP) → Save → **Publish**
4. ตรวจ: `docker exec -u node n8n_auto_email n8n list:workflow --active=true` ต้องเห็นเฉพาะ 02

ทางเลือกระยะยาว (ยังไม่ได้ทำ): ลบ workflow ที่สร้างผ่านหน้าจอ แล้ว CLI import ไฟล์ที่มี id คงที่ครั้งเดียว + ผูก credential — หลังจากนั้น import ซ้ำได้ทุก deploy (issue [I-14](12-known-issues.md))

## ขั้น D — ตรวจหลัง deploy

```bash
curl -s https://automail.myaiaplan.com/api/status                  # "mode":"live"
ssh ... "docker logs automail_web 2>&1 | grep -E 'Master Data|LIVE|⚠️' | tail"   # แท็บ "Master_Data" ในไฟล์ "Integrate Data"
```
- login เว็บ → เห็นลูกค้า ~9,900 ราย, หน้า Our Customers เปิดได้, Settings → Forward Route
- ส่งอีเมลทดสอบเข้ากล่องกลาง (มี prefix + ไฟล์แนบ) → Email_Logs ต้องมีแถว Forwarded ใหม่ (ยืนยันว่า WF02 เวอร์ชันใหม่ทำงาน)

## ย้อนกลับ

```bash
DIR=/opt/automail-insurance/AutoMail_Insurance_Dev_Handoff/n8n_sandbox-main
tar xzf /root/automail-backup-<เวลา>.tgz -C $DIR && cp /root/server.env.bak-<เวลา> $DIR/sheets-app/server/.env
cd $DIR && docker compose up -d --build --no-deps web
```
workflow ย้อนด้วยการ Import from File เวอร์ชันเก่าในหน้าจอ n8n (หรือ n8n → workflow → Version history)

## ให้ agent deploy เองได้ (ไม่บังคับ)
agent ใส่รหัสผ่าน SSH แทนผู้ใช้ไม่ได้ ถ้าต้องการให้ agent ทำ: เจ้าของ server เพิ่ม public key ของเครื่องพัฒนาใน `/root/.ssh/authorized_keys` (`chmod 600`) — ยกเลิกได้โดยลบบรรทัดนั้น
