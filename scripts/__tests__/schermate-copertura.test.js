// Ogni schermata dell'app è nella prova su tutti i dispositivi (npm run schermate). Una rotta nuova
// in src/app/ senza una voce in `schermate` (scripts/schermate.js) fa fallire i test: così nessuna
// schermata futura arriva sugli store senza essere stata vista su telefoni piccoli e grandi,
// pieghevoli, tablet, testo ingrandito, tastiera aperta e sito.
const fs = require('node:fs');
const path = require('node:path');

const { schermate, grandezze, rotteSenzaSchermata } = require('../schermate');
const { dispositivi } = require('../dispositivi');

const cartellaApp = path.resolve(__dirname, '../../src/app');

function fileDelleRotte(cartella) {
  return fs.readdirSync(cartella, { withFileTypes: true }).flatMap((voce) => {
    const pieno = path.join(cartella, voce.name);
    if (voce.isDirectory()) return fileDelleRotte(pieno);
    return /\.tsx?$/.test(voce.name) ? [pieno] : [];
  });
}

/** Da `src/app/(cliente)/prenota/index.tsx` all'indirizzo `/prenota`; `[id]` resta com'è. */
function indirizzoDellaRotta(file) {
  const parti = path
    .relative(cartellaApp, file)
    .replace(/\.(web|native|ios|android)?\.?tsx?$/, '')
    .split(path.sep)
    .filter((parte) => !/^\(.*\)$/.test(parte));
  if (parti.at(-1) === 'index') parti.pop();
  return `/${parti.join('/')}`;
}

function corrisponde(rotta, percorso) {
  const schema = rotta.replace(/\[\.\.\.[^\]]+\]/g, '.+').replace(/\[[^\]]+\]/g, '[^/]+');
  return new RegExp(`^${schema}$`).test(percorso);
}

const rotte = [
  ...new Set(
    fileDelleRotte(cartellaApp)
      .filter((file) => !/[/\\](_layout|\+html|\+not-found)\.tsx?$/.test(file))
      .map(indirizzoDellaRotta),
  ),
];

describe('copertura delle schermate', () => {
  it.each(rotte)('la rotta %s è nella prova su tutti i dispositivi', (rotta) => {
    const coperta = schermate.some((s) =>
      [s.percorso.split('?')[0], ...(s.rotte ?? [])].some((p) => corrisponde(rotta, p)),
    );
    expect(coperta || rotta in rotteSenzaSchermata).toBe(true);
  });

  it('ogni rotta esclusa esiste e ha il motivo', () => {
    for (const [rotta, motivo] of Object.entries(rotteSenzaSchermata)) {
      expect(rotte).toContain(rotta);
      expect(motivo.length).toBeGreaterThan(20);
    }
  });

  it("la prova usa tutti i dispositivi dell'elenco unico", () => {
    expect(grandezze).toBe(dispositivi);
  });

  it('ogni dispositivo ha nome unico, descrizione e misure sensate', () => {
    const nomi = dispositivi.map((d) => d.nome);
    expect(new Set(nomi).size).toBe(nomi.length);
    for (const d of dispositivi) {
      expect(d.descrizione).toBeTruthy();
      // 195: il sito su un telefono da 390 con lo zoom del browser al 200% (prova della 0.2.0, P4).
      expect(d.larghezza).toBeGreaterThanOrEqual(195);
      expect(d.altezza).toBeGreaterThan(d.tastiera ?? 0);
      expect(d.scala).toBeGreaterThan(0);
    }
  });

  it('copre i casi limite chiesti: stretto, largo, girato, testo grande, tastiera, zoom', () => {
    const larghezze = dispositivi.map((d) => d.larghezza);
    expect(Math.min(...larghezze)).toBeLessThanOrEqual(280);
    expect(Math.max(...larghezze)).toBeGreaterThanOrEqual(2560);
    expect(dispositivi.some((d) => d.telefono && d.larghezza > d.altezza)).toBe(true);
    expect(dispositivi.some((d) => d.margini?.sinistra)).toBe(true);
    expect(Math.max(...dispositivi.map((d) => d.scalaTesto ?? 1))).toBeGreaterThanOrEqual(3);
    expect(dispositivi.some((d) => d.tastiera)).toBe(true);
    expect(dispositivi.some((d) => d.nome === 'zoom-400' && d.larghezza === 320)).toBe(true);
  });
});
