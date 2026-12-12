// Come i passi della prenotazione scrivono giorni e ore: sempre nel fuso del salone, 24 ore,
// "oggi" e "domani" contati nel calendario del salone (con l'ora del server, src/lib/orologio.ts).
import {
  alleOra,
  dataPerEsteso,
  formattaOra,
  nomeGiorno,
  nomeMese,
  partiNelFuso,
  siglaGiorno,
  type PartiData,
} from '@/lib/salone/fuso';

import { prezzoEsteso } from './catalogo';
import { aggiungiGiorni, chiaveGiorno, dataLocale } from './orari';

type Vicinanza = 'oggi' | 'domani' | null;

function vicinanza(parti: PartiData, fuso: string, adesso: Date): Vicinanza {
  const oggi = dataLocale(adesso, fuso);
  const giorno = chiaveGiorno(parti);
  if (giorno === oggi) return 'oggi';
  if (giorno === aggiungiGiorni(oggi, 1)) return 'domani';
  return null;
}

/** "Oggi · 18:15", "Domani, giovedì · 9:30", "Venerdì 11 · 15:00" (elenco dei primi posti). */
export function quandoPostoLibero(inizio: Date, fuso: string, adesso: Date): string {
  const p = partiNelFuso(inizio, fuso);
  const ora = formattaOra(p.ore, p.minuti);
  const vicino = vicinanza(p, fuso, adesso);
  if (vicino === 'oggi') return `Oggi · ${ora}`;
  if (vicino === 'domani') return `Domani, ${nomeGiorno(p.giornoSettimana).toLowerCase()} · ${ora}`;
  return `${nomeGiorno(p.giornoSettimana)} ${p.giorno} · ${ora}`;
}

/** "domani alle 9:30", "oggi alle 18:15", "venerdì 11 alle 15:00" (card "Primo posto libero"). */
export function quandoInFrase(inizio: Date, fuso: string, adesso: Date): string {
  const p = partiNelFuso(inizio, fuso);
  const ora = alleOra(p.ore, p.minuti);
  const vicino = vicinanza(p, fuso, adesso);
  if (vicino) return `${vicino} ${ora}`;
  return `${nomeGiorno(p.giornoSettimana).toLowerCase()} ${p.giorno} ${ora}`;
}

/** "Gio 10 · 17:30" (barra di riepilogo, "Ne hai già uno"). */
export function quandoBreve(inizio: Date, fuso: string): string {
  const p = partiNelFuso(inizio, fuso);
  return `${siglaGiorno(p.giornoSettimana)} ${p.giorno} · ${formattaOra(p.ore, p.minuti)}`;
}

/** "Giovedì 10 dicembre, 6 orari liberi" per lo screen reader sulla tessera del giorno. */
export function etichettaGiorno(parti: PartiData, orari: number): string {
  return `${dataPerEsteso(parti)}, ${orari === 1 ? '1 orario libero' : `${orari} orari liberi`}`;
}

/** "Giovedì 10 dicembre, 17:30, libero" per lo screen reader sull'orario. */
export function etichettaOrario(parti: PartiData): string {
  return `${dataPerEsteso(parti)}, ${formattaOra(parti.ore, parti.minuti)}, libero`;
}

/** "6 posti liberi giovedì" sopra la striscia dei giorni. */
export function postiDelGiorno(parti: PartiData, orari: number): string {
  const giorno = nomeGiorno(parti.giornoSettimana).toLowerCase();
  return orari === 1 ? `1 posto libero ${giorno}` : `${orari} posti liberi ${giorno}`;
}

// --- Limite per spostare o disdire e passo 3 ------------------------------------------------

/**
 * true se l'orario è già dentro il limite per spostare o disdire (per esempio fra due ore con
 * limite 3): il passo 2 lo dice prima di "Conferma". Solo per avvisare: per gli appuntamenti
 * esistenti il limite vero lo dà il server (`modificabile_fino`).
 */
export function dentroIlLimite(inizio: Date, oreLimite: number | null, adesso: Date): boolean {
  // Come il server: dentro se mancano meno di `oreLimite` ore; null vuol dire nessun limite.
  if (oreLimite === null) return false;
  return inizio.getTime() - adesso.getTime() < oreLimite * 3_600_000;
}

/** "fino a 3 ore prima", "fino a un'ora prima"; con limite 0 o nessun limite, "fino all'inizio". */
export function limiteModifica(oreLimite: number | null): string {
  if (oreLimite === null || oreLimite <= 0) return 'fino all’inizio';
  return oreLimite === 1 ? 'fino a un’ora prima' : `fino a ${oreLimite} ore prima`;
}

/** L'avviso del passo 2 per un orario dentro il limite. */
export function avvisoDentroIlLimite(oreLimite: number): string {
  const manca = oreLimite === 1 ? 'Manca meno di un’ora' : `Mancano meno di ${oreLimite} ore`;
  return `${manca}: una volta confermato, non potrai spostarlo o disdirlo dall’app.`;
}

/**
 * Il titolo del passo 3: "Ci vediamo oggi.", "Ci vediamo domani.", "Ci vediamo giovedì." nella
 * settimana, "Ci vediamo il 24 dicembre." (o "l'8 gennaio") più avanti: un giorno della settimana
 * sarebbe ambiguo. Solo per appuntamenti futuri: quelli passati la schermata non li mostra.
 */
export function titoloConferma(inizio: Date, fuso: string, adesso: Date): string {
  const p = partiNelFuso(inizio, fuso);
  const vicino = vicinanza(p, fuso, adesso);
  if (vicino) return `Ci vediamo ${vicino}.`;
  const oggi = dataLocale(adesso, fuso);
  if (chiaveGiorno(p) <= aggiungiGiorni(oggi, 6)) {
    return `Ci vediamo ${nomeGiorno(p.giornoSettimana).toLowerCase()}.`;
  }
  // "l'8", "l'11", "l'1": davanti a una vocale l'articolo si elide.
  const articolo = [1, 8, 11].includes(p.giorno) ? 'l’' : 'il ';
  return `Ci vediamo ${articolo}${p.giorno} ${nomeMese(p.mese)}.`;
}

/** "Sfumatura con Luigi G., giovedì 10 dicembre alle 17:30." sotto il titolo del passo 3. */
export function rigaConferma(
  a: { servizio: string; barbiere: string; inizio: Date },
  fuso: string,
) {
  return `${a.servizio} con ${a.barbiere}, ${giornoEOraInFrase(a.inizio, fuso)}.`;
}

/** "giovedì 10 dicembre alle 17:30", "giovedì 10 dicembre all'8:30": data e ora dentro una frase. */
export function giornoEOraInFrase(inizio: Date, fuso: string): string {
  const p = partiNelFuso(inizio, fuso);
  return `${dataPerEsteso(p).toLowerCase()} ${alleOra(p.ore, p.minuti)}`;
}

/**
 * Sotto la riga della conferma di uno spostamento: che è uno spostamento e da dove, il prezzo se
 * il listino è cambiato (il nuovo appuntamento prende il prezzo di adesso, come una prenotazione
 * nuova: R-22) e il calendario, dove l'evento aggiunto prima resta all'ora vecchia.
 */
export function rigaSpostamento(
  vecchio: { inizio: Date; prezzoCentesimi: number },
  nuovo: { prezzoCentesimi: number },
  fuso: string,
): string {
  const parti = [`Spostato da ${giornoEOraInFrase(vecchio.inizio, fuso)}.`];
  if (vecchio.prezzoCentesimi !== nuovo.prezzoCentesimi) {
    parti.push(`Il prezzo ora è ${prezzoEsteso(nuovo.prezzoCentesimi)}.`);
  }
  parti.push('Se l’avevi nel calendario, togli l’evento vecchio.');
  return parti.join(' ');
}
