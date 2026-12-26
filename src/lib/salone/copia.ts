// Copia sul dispositivo dei dati pubblici del salone (impostazioni, orari, barbieri,
// ultimi lavori e prodotti della Home): dalla seconda
// apertura la Home li mostra subito, senza skeleton, e intanto li rilegge dal server (docs/guida/
// apertura.md, "Dati già pronti"). Solo dati pubblici, uguali per tutti i clienti: mai orari liberi,
// appuntamenti o dati dell'account. Qui le regole pure; dove si salva è in archivio(.web).ts.
import type { Contatti } from './contatti';
import type { ContenutiHome } from './contenuti-home';
import type { Barbiere, DatiSalone } from './lettura';
import type { RigaOrario } from './orari';

/** Oltre questa età la copia non si usa più: meglio gli skeleton che orari di un mese fa. */
export const etaMassimaCopiaMs = 30 * 24 * 60 * 60 * 1000;

/** Cambia se cambia la forma dei dati salvati: le copie vecchie si ignorano. */
export const versioneCopia = 2;

type Copia<T> = { versione: number; salvataIl: number; dati: T };

export function scriviCopia<T>(dati: T, adesso: number): string {
  const copia: Copia<T> = { versione: versioneCopia, salvataIl: adesso, dati };
  return JSON.stringify(copia);
}

/**
 * La copia salvata, se è leggibile, della forma giusta e non troppo vecchia. Qualunque cosa strana
 * (testo rovinato, versione diversa, data nel futuro) vale come nessuna copia: si legge dal server.
 */
export function leggiCopia<T>(
  testo: string | null,
  valida: (dati: unknown) => dati is T,
  adesso: number,
): { dati: T; salvataIl: number } | null {
  if (!testo) return null;
  let grezza: unknown;
  try {
    grezza = JSON.parse(testo);
  } catch {
    return null;
  }
  if (!oggetto(grezza)) return null;
  const { versione, salvataIl, dati } = grezza;
  if (versione !== versioneCopia) return null;
  if (typeof salvataIl !== 'number' || !Number.isFinite(salvataIl)) return null;
  const eta = adesso - salvataIl;
  if (eta < 0 || eta > etaMassimaCopiaMs) return null;
  if (!valida(dati)) return null;
  return { dati, salvataIl };
}

function oggetto(valore: unknown): valore is Record<string, unknown> {
  return typeof valore === 'object' && valore !== null && !Array.isArray(valore);
}

const testoONull = (v: unknown) => v === null || typeof v === 'string';

function eContatti(v: unknown): v is Contatti {
  if (!oggetto(v)) return false;
  const { posizione } = v;
  const posizioneOk =
    posizione === null ||
    (oggetto(posizione) &&
      Number.isFinite(posizione.latitudine) &&
      Number.isFinite(posizione.longitudine));
  return (
    ['indirizzo', 'citta', 'telefono', 'whatsapp', 'instagram'].every((k) => testoONull(v[k])) &&
    posizioneOk
  );
}

function eRigaOrario(v: unknown): v is RigaOrario {
  return (
    oggetto(v) &&
    Number.isInteger(v.giorno_settimana) &&
    typeof v.inizio === 'string' &&
    typeof v.fine === 'string'
  );
}

export function eDatiSalone(v: unknown): v is DatiSalone {
  return (
    oggetto(v) &&
    typeof v.fuso === 'string' &&
    v.fuso.length > 0 &&
    eContatti(v.contatti) &&
    Array.isArray(v.orari) &&
    v.orari.every(eRigaOrario)
  );
}

export function eBarbieri(v: unknown): v is Barbiere[] {
  return (
    Array.isArray(v) &&
    v.every(
      (b) =>
        oggetto(b) &&
        typeof b.id === 'string' &&
        typeof b.nome === 'string' &&
        b.nome.length > 0 &&
        testoONull(b.fotoPercorso),
    )
  );
}

const positivo = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export function eContenutiHome(v: unknown): v is ContenutiHome {
  return (
    oggetto(v) &&
    Array.isArray(v.lavori) &&
    v.lavori.every(
      (l) =>
        oggetto(l) &&
        ['id', 'foto', 'categoria', 'creatoIl'].every((k) => typeof l[k] === 'string') &&
        (l.barbiere === null || (oggetto(l.barbiere) && typeof l.barbiere.nome === 'string')),
    ) &&
    Array.isArray(v.prodotti) &&
    v.prodotti.every(
      (p) =>
        oggetto(p) &&
        ['id', 'foto', 'nome', 'descrizione'].every((k) => typeof p[k] === 'string') &&
        positivo(p.prezzoCentesimi) &&
        (p.unita === 'pezzo' || ((p.unita === 'ml' || p.unita === 'g') && positivo(p.quantita))),
    )
  );
}
