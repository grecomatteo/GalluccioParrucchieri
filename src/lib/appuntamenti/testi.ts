// Come l'elenco e il dettaglio degli appuntamenti scrivono giorni, ore, limite e stato: sempre nel
// fuso del salone, con l'ora del server per "oggi" e "domani" (src/lib/orologio.ts).
import { aggiungiGiorni, chiaveGiorno, dataLocale } from '@/lib/prenotazione/orari';
import {
  dataPerEsteso,
  formattaOra,
  nomeGiorno,
  nomeMese,
  partiNelFuso,
  siglaGiorno,
} from '@/lib/salone/fuso';

import type { Appuntamento } from './lettura';

/** "Gio · 17:30": il titolo grande del dettaglio e della card del prossimo. */
export function giornoEOra(inizio: Date, fuso: string): string {
  const p = partiNelFuso(inizio, fuso);
  return `${siglaGiorno(p.giornoSettimana)} · ${formattaOra(p.ore, p.minuti)}`;
}

/**
 * "Giovedì 10 dicembre": sopra il titolo del dettaglio e nell'etichetta delle righe. Con `adesso`,
 * un giorno di un altro anno prende l'anno ("Giovedì 24 dicembre 2025").
 */
export function giornoEsteso(inizio: Date, fuso: string, adesso?: Date): string {
  const p = partiNelFuso(inizio, fuso);
  const testo = dataPerEsteso(p);
  if (!adesso || partiNelFuso(adesso, fuso).anno === p.anno) return testo;
  return `${testo} ${p.anno}`;
}

/** "17:30". */
export function soloOra(inizio: Date, fuso: string): string {
  const p = partiNelFuso(inizio, fuso);
  return formattaOra(p.ore, p.minuti);
}

/**
 * La tessera della riga, come un foglio di calendario: mese in sigla e numero del giorno
 * ({ mese: "Dic", numero: 24 }), più la sigla del giorno per il testo accanto ("Gio"). Il mese
 * serve nei passati, dove lo stesso numero torna ogni mese. Le sigle italiane dei mesi sono le
 * prime tre lettere (gen, feb, ... dic).
 */
export function tesseraData(inizio: Date, fuso: string) {
  const p = partiNelFuso(inizio, fuso);
  const mese = nomeMese(p.mese).slice(0, 3);
  return {
    giorno: siglaGiorno(p.giornoSettimana),
    numero: p.giorno,
    mese: mese.charAt(0).toUpperCase() + mese.slice(1),
  };
}

/** "di oggi", "di domani", "di giovedì" nella settimana, "del 24 dicembre" più avanti. */
function diQualeGiorno(istante: Date, fuso: string, adesso: Date): string {
  const p = partiNelFuso(istante, fuso);
  const oggi = dataLocale(adesso, fuso);
  const giorno = chiaveGiorno(p);
  if (giorno === oggi) return 'di oggi';
  if (giorno === aggiungiGiorni(oggi, 1)) return 'di domani';
  if (giorno > oggi && giorno <= aggiungiGiorni(oggi, 6)) {
    return `di ${nomeGiorno(p.giornoSettimana).toLowerCase()}`;
  }
  // "dell'8", "dell'11", "dell'1": davanti a una vocale l'articolo si elide.
  const articolo = [1, 8, 11].includes(p.giorno) ? 'dell’' : 'del ';
  return `${articolo}${p.giorno} ${nomeMese(p.mese)}`;
}

/**
 * "Puoi disdirlo da qui fino alle 14:30 di giovedì." con il limite del server
 * (`modificabile_fino`); `null` se non si può più (o non è prenotato).
 */
export function fraseLimite(a: Appuntamento, fuso: string, adesso: Date): string | null {
  const fino = a.modificabileFino;
  if (a.stato !== 'prenotato' || !fino || fino <= adesso) return null;
  const ora = soloOra(fino, fuso);
  // "fino alle 14:30", ma "fino all'1:00", "fino all'8:30", "fino all'11:00".
  const p = partiNelFuso(fino, fuso);
  const alle = [1, 8, 11].includes(p.ore) ? 'all’' : 'alle ';
  return `Puoi disdirlo da qui fino ${alle}${ora} ${diQualeGiorno(fino, fuso, adesso)}.`;
}

/** "60 minuti", "1 minuto". */
export function durataTesto(a: Pick<Appuntamento, 'inizio' | 'fine'>): string {
  const minuti = Math.round((a.fine.getTime() - a.inizio.getTime()) / 60_000);
  return minuti === 1 ? '1 minuto' : `${minuti} minuti`;
}

/**
 * Come è andato, per i passati e per il dettaglio: null per un prenotato ancora da fare. Con
 * `adesso`, un prenotato già iniziato è "In corso" e uno finito che il salone non ha ancora
 * segnato è "Concluso". Il vecchio appuntamento di uno spostamento (che l'elenco non mostra, ma si
 * può aprire da un vecchio collegamento) è "Spostato".
 */
export function statoTesto(
  a: Pick<Appuntamento, 'stato' | 'motivo'> & Partial<Pick<Appuntamento, 'inizio' | 'fine'>>,
  adesso?: Date,
): string | null {
  switch (a.stato) {
    case 'prenotato':
      if (!adesso || !a.inizio || !a.fine || a.inizio > adesso) return null;
      return a.fine > adesso ? 'In corso' : 'Concluso';
    case 'svolto':
      return 'Fatto';
    case 'mancato':
      return 'Non presentato';
    case 'annullato':
      if (a.motivo === 'disdetta_cliente') return 'Disdetto';
      if (a.motivo === 'salone') return 'Annullato dal salone';
      if (a.motivo === 'spostato') return 'Spostato';
      return 'Annullato';
    default:
      return null;
  }
}

/** "Liberi il posto di giovedì alle 17:30 con Luigi. Qualcun altro potrà prenderlo." */
export function frasePostoLiberato(a: Appuntamento, fuso: string, adesso: Date): string {
  const p = partiNelFuso(a.inizio, fuso);
  const alle = [1, 8, 11].includes(p.ore) ? 'all’' : 'alle ';
  // "con Luigi G." non prende un secondo punto.
  const punto = a.barbiere.nome.endsWith('.') ? '' : '.';
  return `Liberi il posto ${diQualeGiorno(a.inizio, fuso, adesso)} ${alle}${soloOra(a.inizio, fuso)} con ${a.barbiere.nome}${punto} Qualcun altro potrà prenderlo.`;
}

/** Che cosa può fare il cliente per cambiare l'appuntamento, secondo i contatti che il salone ha. */
export function comeContattare(c: { telefono?: string; whatsapp?: string }): string {
  if (c.telefono && c.whatsapp) return 'chiama o scrivi al salone';
  if (c.telefono) return 'chiama il salone';
  if (c.whatsapp) return 'scrivi al salone';
  return 'passa in salone';
}
