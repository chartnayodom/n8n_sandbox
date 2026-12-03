// เปิด server (port 3001) + client (port 3000) พร้อมกันในหน้าต่างเดียว: npm run dev (ใน sheets-app)
// Ctrl+C ปิดทั้งคู่ ถ้าตัวใดตัวหนึ่งหยุด อีกตัวจะถูกปิดตามด้วย
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// ติดตั้ง dependencies ให้ก่อนถ้ายังไม่มี (เครื่องใหม่ / clone ใหม่)
for (const dir of ['server', 'client']) {
  if (!fs.existsSync(path.join(__dirname, dir, 'node_modules'))) {
    console.log(`[dev] npm install ใน ${dir} ...`);
    execSync('npm install', { cwd: path.join(__dirname, dir), stdio: 'inherit' });
  }
}

const procs = [];
let stopping = false;
const stopAll = () => {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    if (p.exitCode !== null) continue;
    // Windows: kill() ปิดแค่ shell ต้องใช้ taskkill /T เพื่อปิด node ข้างในด้วย
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    else p.kill('SIGTERM');
  }
};

for (const [name, script] of [['server', 'server'], ['client', 'client']]) {
  const p = spawn('npm', ['run', script], { cwd: __dirname, stdio: 'inherit', shell: true });
  p.on('exit', code => { console.log(`[dev] ${name} หยุดทำงาน (code ${code})`); stopAll(); });
  procs.push(p);
}

process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
console.log('[dev] server → http://localhost:3001  |  เว็บ → http://localhost:3000');
