# Broadcast ส่งจาก sheets-app server ด้วย nodemailer ไม่ผ่าน n8n

อีเมลอื่นทั้งหมดของระบบส่งผ่าน n8n (SMTP node) แต่ Broadcast ต้องฝังรูป (postcard) ไว้ในเนื้อหา ซึ่ง node Send Email ของ n8n ทำแบบ inline/CID ไม่ได้ และ Gmail/Outlook บล็อกรูปแบบ `data:` จึงให้ server ส่ง Broadcast เองด้วย nodemailer (`attachDataUrls`) โดยใช้บัญชี Gmail + App Password เดียวกับที่ server ใช้อ่าน IMAP อยู่แล้ว และเขียนผลลง Email_Logs เอง

## Considered Options
- ส่งผ่าน n8n โดยให้รูปเป็นไฟล์แนบ: ไม่ได้ postcard ตามที่ต้องการ
- ส่งผ่าน n8n โดยใช้ลิงก์รูปสาธารณะ (Drive): ลิงก์ Drive ไม่เสถียรและบาง client บล็อกรูปภายนอก

## Consequences
- ระบบมีทางส่งอีเมล 2 ทาง: ถ้าเปลี่ยนบัญชีผู้ส่งต้องแก้ทั้ง credential ใน n8n และ `SMTP_*` / `IMAP_*` ใน .env ของ server
