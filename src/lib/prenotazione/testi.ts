// Come i passi della prenotazione scrivono giorni e ore: sempre nel fuso del salone, 24 ore,
// "oggi" e "domani" contati nel calendario del salone (con l'ora del server, src/lib/orologio.ts).
import {
  dataPerEsteso,
  formattaOra,
  nomeGiorno,
  partiNelFuso,
  siglaGiorno,
  type PartiData,
} from '@/lib/salone/fuso';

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
  const ora = `alle ${formattaOra(p.ore, p.minuti)}`;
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
