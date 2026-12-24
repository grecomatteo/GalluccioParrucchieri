// Come il dettaglio di un appuntamento del gestionale (schermata 26) scrive cliente, orario, fisso
// e storico, e quali azioni offre adesso. Tutto puro: il fuso del salone e l'ora del server
// arrivano da chi chiama, così i casi rari (mezzanotte, un altro anno, un'ora prima) si provano.
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { formattaOra, nomeGiorno, nomeMese, partiNelFuso, type Giorno } from '@/lib/salone/fuso';

import type { ClienteDettaglio, DettaglioAppuntamento, VoceStorico } from './appuntamento';
import { giornoNelSalone } from './giorni';

/** "Non venuto" si segna da un'ora prima dell'inizio (regola del database, migrazione 0032). */
export const anticipoNonVenuto = 60 * 60 * 1000;

/** "Franco Pace"; "Cliente" se i dati non ci sono più (account eliminato o cancellati). */
export function nomeCliente(c: ClienteDettaglio): string {
  if (c.tipo === 'anonimo') return 'Cliente';
  return c.cognome ? `${c.nome} ${c.cognome}` : c.nome;
}

function tagli(n: number): string {
  if (n === 0) return 'nessun taglio';
  return n === 1 ? '1 taglio' : `${n} tagli`;
}

function mancati(n: number): string {
  if (n === 0) return 'mai mancato';
  return n === 1 ? 'mancato 1 volta' : `mancato ${n} volte`;
}

/**
 * La riga sotto il nome: "Cliente dal 2023 · 14 tagli · mai mancato", "Senza app · 3 tagli".
 * Solo conteggi: niente email né date di nascita (specifica, schermata 26).
 */
export function rigaCliente(c: ClienteDettaglio, fuso: string): string {
  if (c.tipo === 'anonimo') return 'Dati del cliente non più disponibili';
  if (c.tipo === 'senza_app') {
    return ['Senza app', tagli(c.tagli), c.mancati > 0 ? mancati(c.mancati) : null]
      .filter(Boolean)
      .join(' · ');
  }
  const dal = c.clienteDal ? `Cliente dal ${partiNelFuso(c.clienteDal, fuso).anno}` : 'Cliente';
  return [dal, tagli(c.tagli), mancati(c.mancati)].join(' · ');
}

/** "Oggi", "Domani", "Ieri", "Gio 10 dic", "Gio 10 dic 2025" (un altro anno). */
function giornoBreve(istante: Date, fuso: string, adesso: Date): string {
  const giorno = giornoNelSalone(istante, fuso);
  const oggi = giornoNelSalone(adesso, fuso);
  if (giorno && oggi) {
    if (giorno === oggi) return 'Oggi';
    if (giorno === aggiungiGiorni(oggi, 1)) return 'Domani';
    if (giorno === aggiungiGiorni(oggi, -1)) return 'Ieri';
  }
  const p = partiNelFuso(istante, fuso);
  const base = `${nomeGiorno(p.giornoSettimana).slice(0, 3)} ${p.giorno} ${nomeMese(p.mese).slice(0, 3)}`;
  return partiNelFuso(adesso, fuso).anno === p.anno ? base : `${base} ${p.anno}`;
}

function ora(istante: Date, fuso: string): string {
  const p = partiNelFuso(istante, fuso);
  return formattaOra(p.ore, p.minuti);
}

/** "Oggi · 17:30 – 18:30". */
export function quandoTesto(inizio: Date, fine: Date, fuso: string, adesso: Date): string {
  return `${giornoBreve(inizio, fuso, adesso)} · ${ora(inizio, fuso)} – ${ora(fine, fuso)}`;
}

/** "Ogni giovedì", "Ogni 2 settimane, il giovedì". */
export function fissoTesto(
  serie: Pick<NonNullable<DettaglioAppuntamento['serie']>, 'ogniSettimane' | 'giornoSettimana'>,
): string {
  const giorno = nomeGiorno(serie.giornoSettimana as Giorno).toLowerCase();
  return serie.ogniSettimane === 1
    ? `Ogni ${giorno}`
    : `Ogni ${serie.ogniSettimane} settimane, il ${giorno}`;
}

/** Lo stato di un appuntamento che non è più da fare; null per uno prenotato. */
export function statoDettaglio(d: DettaglioAppuntamento, adesso: Date): string | null {
  if (d.stato === 'annullato') {
    switch (d.motivo) {
      case 'disdetta_cliente':
        return 'Disdetto dal cliente';
      case 'spostato':
        return 'Spostato: c’è l’appuntamento nuovo';
      case 'chiusura':
        return 'Annullato per una chiusura';
      case 'serie':
        return 'Annullato: il fisso è stato tolto';
      case 'account_eliminato':
        return 'Annullato: il cliente ha eliminato l’account';
      default:
        return 'Annullato dal salone';
    }
  }
  if (d.stato === 'mancato') return 'Non venuto';
  if (d.stato === 'svolto') return 'Fatto';
  if (d.fine <= adesso) return 'Passato';
  if (d.inizio <= adesso) return 'In corso';
  return null;
}

export type AzioniDettaglio = {
  /** Chiama e WhatsApp, se c'è un telefono: da fare, in corso o non venuto. */
  contatti: boolean;
  /** Sposta e Annulla: solo prima dell'inizio. */
  modifica: boolean;
  /** "Segna come non venuto": prenotato, da un'ora prima dell'inizio. */
  nonVenuto: boolean;
  /** "Era venuto": segnato come non venuto, per tornare indietro. */
  eraVenuto: boolean;
  /** "Correggi": la giornata è confermata, il timbro segue la correzione. */
  correggi: boolean;
};

export function azioniDettaglio(d: DettaglioAppuntamento, adesso: Date): AzioniDettaglio {
  const prenotato = d.stato === 'prenotato';
  const telefono = d.cliente.tipo !== 'anonimo' && d.cliente.telefono !== null;
  return {
    contatti: telefono && (prenotato || d.stato === 'mancato'),
    modifica: prenotato && d.inizio > adesso,
    nonVenuto:
      !d.confermato && prenotato && d.inizio.getTime() - anticipoNonVenuto <= adesso.getTime(),
    eraVenuto: !d.confermato && d.stato === 'mancato',
    correggi: d.confermato && (d.stato === 'svolto' || d.stato === 'mancato'),
  };
}

/** Il prossimo istante in cui le azioni cambiano (inizio meno un'ora, inizio, fine), o null. */
export function prossimoCambio(d: DettaglioAppuntamento, adesso: Date): Date | null {
  const istanti = [d.inizio.getTime() - anticipoNonVenuto, d.inizio.getTime(), d.fine.getTime()];
  const dopo = istanti.filter((t) => t > adesso.getTime());
  return dopo.length > 0 ? new Date(Math.min(...dopo)) : null;
}

/**
 * Chiama e WhatsApp dal telefono del cliente. Il database li salva già in formato internazionale
 * ("+393331234567"): WhatsApp vuole le sole cifre; un numero senza prefisso non apre WhatsApp.
 */
export function collegamentiCliente(telefono: string): { chiama: string; whatsapp: string | null } {
  const pulito = telefono.replace(/[\s().-]/g, '');
  return {
    chiama: `tel:${pulito}`,
    whatsapp: /^\+\d{8,15}$/.test(pulito) ? `https://wa.me/${pulito.slice(1)}` : null,
  };
}

/** "oggi 18:02", "ieri 18:02", "2 dic 18:04", "2 dic 2025 18:04". */
function quandoStorico(istante: Date, fuso: string, adesso: Date): string {
  const giorno = giornoNelSalone(istante, fuso);
  const oggi = giornoNelSalone(adesso, fuso);
  const p = partiNelFuso(istante, fuso);
  let data: string;
  if (giorno && giorno === oggi) data = 'oggi';
  else if (giorno && oggi && giorno === aggiungiGiorni(oggi, -1)) data = 'ieri';
  else {
    data = `${p.giorno} ${nomeMese(p.mese).slice(0, 3)}`;
    if (partiNelFuso(adesso, fuso).anno !== p.anno) data += ` ${p.anno}`;
  }
  return `${data} ${formattaOra(p.ore, p.minuti)}`;
}

/** "da Dario R.", "dal cliente", "dal salone" (staff che non c'è più, o l'app stessa). */
function daChi(v: VoceStorico): string {
  if (v.autore === 'cliente') return 'dal cliente';
  if (v.autore === 'staff' && v.chi) return `da ${v.chi}`;
  return 'dal salone';
}

function cosa(v: VoceStorico): string {
  switch (v.azione) {
    case 'creato':
      return v.autore === 'cliente' ? 'Prenotato dall’app' : `Segnato ${daChi(v)}`;
    case 'spostato':
      return `Spostato ${daChi(v)}`;
    case 'modificato':
      return v.prima && v.prima.servizio !== v.dopo.servizio
        ? `Servizio cambiato ${daChi(v)}`
        : `Cambiato ${daChi(v)}`;
    case 'annullato':
      return v.autore === 'cliente' ? 'Disdetto dal cliente' : `Annullato ${daChi(v)}`;
    case 'mancato':
      return `Segnato come non venuto ${daChi(v)}`;
    case 'era_venuto':
      return `Segnato come venuto ${daChi(v)}`;
    case 'svolto':
      return 'Segnato come fatto';
    case 'riattivato':
      return `Riattivato ${daChi(v)}`;
    case 'collegato':
      return `Passato sull’account del cliente ${daChi(v)}`;
  }
}

/**
 * "Prenotato dall'app · 2 dic 18:04", "Spostato da Dario R. · ieri 18:02". Solo nomi dello staff
 * e "il cliente": mai i dati di altri (T3-08).
 */
export function fraseStorico(v: VoceStorico, fuso: string, adesso: Date): string {
  return `${cosa(v)} · ${quandoStorico(v.quando, fuso, adesso)}`;
}
