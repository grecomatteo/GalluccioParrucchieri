// Controllo di salute per Docker: il postino è vivo se ha finito un giro di recente.
// Esce con 0 se il file di salute è stato toccato negli ultimi tre intervalli (almeno 90 s).

import { statSync } from 'node:fs';

const variabile = process.env.POSTINO_FILE_SALUTE;
// Vuoto = file di salute spento (come in configurazione.ts): il controllo non ha niente da guardare.
if (variabile === '') process.exit(0);
const file = variabile ?? '/tmp/postino-vivo';
const intervalloS = Number(process.env.POSTINO_INTERVALLO_SECONDI) || 30;
const massimoMs = Math.max(90, intervalloS * 3) * 1000;

try {
  const eta = Date.now() - statSync(file).mtimeMs;
  process.exit(eta <= massimoMs ? 0 : 1);
} catch {
  process.exit(1);
}
