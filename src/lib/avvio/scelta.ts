// Regole dell'avvio, senza React: quale apertura mostrare, quanto è avanzato l'avvio e quando il
// logo può lasciare il posto alla Home (DESIGN.md, "Logo all'apertura"; docs/guida/apertura.md).

/**
 * `completa` alla prima apertura di una versione, `media` (lo stesso logo con le forbici, a velocità
 * doppia) a ogni altro avvio, `ferma` con "riduci movimento".
 */
export type TipoApertura = 'completa' | 'media' | 'ferma';

export function sceltaApertura({
  riduciMovimento,
  versioneVista,
  versioneAttuale,
}: {
  riduciMovimento: boolean;
  /** L'ultima versione dell'app che ha mostrato l'apertura su questo dispositivo, se si sa. */
  versioneVista: string | null;
  versioneAttuale: string;
}): TipoApertura {
  if (riduciMovimento) return 'ferma';
  return versioneVista === versioneAttuale ? 'media' : 'completa';
}

/** I passi dell'avvio che l'apertura copre. */
export type PassiAvvio = {
  /** Font pronti (sul sito si scaricano; sul telefono sono già nell'app). */
  font: boolean;
  /** Sessione salvata letta: si sa se il cliente è collegato. */
  sessione: boolean;
  /** Primi dati della Home (salone e barbieri) arrivati, o falliti: la Home mostra l'errore. */
  dati: boolean;
};

/** Da 0 a 1: la parte di tratteggio che le forbici possono tagliare. */
export function avanzamentoAvvio(passi: PassiAvvio): number {
  const fatti = [passi.font, passi.sessione, passi.dati].filter(Boolean).length;
  return fatti / 3;
}

/** Oltre questo tempo dall'inizio la Home compare comunque, con i suoi skeleton. */
export const attesaMassimaMs = 5000;

/**
 * Rete di sicurezza: oltre questo tempo dal montaggio l'apertura si toglie comunque, anche se
 * qualcosa si è inceppato (sul sito vale anche senza JavaScript funzionante, con una regola CSS in
 * src/app/+html.tsx). Più lungo della completa (2,9 s) più l'attesa massima.
 */
export const attesaSicurezzaMs = 10_000;

/**
 * Oltre la fine dell'animazione il logo aspetta i dati della Home al massimo questo tempo: poi la
 * Home entra con gli skeleton. Un'attesa breve evita il salto logo-skeleton-contenuto quando i dati
 * sono quasi arrivati; una lunga terrebbe fermo il cliente sul logo con la rete lenta.
 */
export const attesaDatiMs = 1000;

/**
 * Il logo esce quando la sua animazione è finita e la Home è pronta con il suo contenuto: font,
 * sessione e primi dati (arrivati o falliti: la Home mostra l'errore). Così il logo copre il
 * caricamento e non lascia il posto a una Home vuota. I dati si aspettano al massimo `attesaDatiMs`
 * dopo la fine dell'animazione, font e sessione fino a `attesaMassimaMs` dall'inizio: poi si esce
 * comunque e la Home mostra gli skeleton.
 */
export function puoUscire({
  animazioneFinita,
  passi,
  trascorsoMs,
  dopoFineMs = 0,
}: {
  animazioneFinita: boolean;
  passi: PassiAvvio;
  /** Dall'inizio dell'animazione. */
  trascorsoMs: number;
  /** Dalla fine dell'animazione. */
  dopoFineMs?: number;
}): boolean {
  if (!animazioneFinita) return false;
  if (trascorsoMs >= attesaMassimaMs) return true;
  if (!passi.font || !passi.sessione) return false;
  return passi.dati || dopoFineMs >= attesaDatiMs;
}
