// Controllo di salute per Docker: il postino è vivo se ha finito un giro di recente.
// Esce con 0 se il file di salute è stato toccato negli ultimi tre intervalli (almeno 90 s).

import { statSync } from 'node:fs';

const file = process.env.POSTINO_FILE_SALUTE || '/tmp/postino-vivo';
const intervalloS = Number(process.env.POSTINO_INTERVALLO_SECONDI) || 30;
const massimoMs = Math.max(90, intervalloS * 3) * 1000;

try {
  const eta = Date.now() - statSync(file).mtimeMs;
  process.exit(eta <= massimoMs ? 0 : 1);
} catch {
  process.exit(1);
}
