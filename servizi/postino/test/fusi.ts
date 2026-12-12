// Rilancia i test dei testi con il server in fusi diversi: le date delle notifiche devono
// dipendere solo dal fuso del salone, mai da quello della macchina (TZ).
import { spawnSync } from 'node:child_process';

for (const fuso of ['UTC', 'America/New_York', 'Pacific/Kiritimati', 'Asia/Kolkata']) {
  const r = spawnSync(process.execPath, ['--test', 'test/testi.test.ts'], {
    env: { ...process.env, TZ: fuso },
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    process.stdout.write(r.stdout + r.stderr);
    console.error(`Test dei testi falliti con TZ=${fuso}`);
    process.exit(1);
  }
  console.log(`ok  testi con TZ=${fuso}`);
}
