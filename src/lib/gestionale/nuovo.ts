// Il nuovo appuntamento del gestionale (schermata 27): i conti puri dietro la schermata. Giorno e
// ora scritti nel fuso del salone diventano un istante (anche il giorno del cambio d'ora), l'ora
// a mano si legge come la scrive chi è in negozio ("930", "9.30", "9:30"), e la scelta di "Chi
// viene?" diventa uno dei tre modi che accetta `salone_nuovo_appuntamento`.
import { leggiData, testoData } from '@/components/mini-calendario/mese';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { formattaOra, nomeGiorno, nomeMese, partiNelFuso } from '@/lib/salone/fuso';
import { testoDurata } from '@/components/regolatore/valori';
import { parametroUuid } from '@/lib/prenotazione/parametri';

import { controllaNomeNuovo, type SceltaChi } from './clienti';
import { testoPrezzoServizio } from './servizi';
import type { ChiViene } from './operazioni';

/**
 * Fin dove lo staff sceglie il giorno: un anno da oggi, come `orari_liberi_salone` (oltre
 * risponde `parametri_non_validi`). È un limite tecnico del server, non un dato del salone.
 */
export const giorniAvantiStaff = 366;

const minutiNelGiorno = 24 * 60;
const minuto = 60_000;

function scartoDelFuso(istante: number, fuso: string): number {
  const p = partiNelFuso(new Date(istante), fuso);
  const comeUtc = Date.UTC(p.anno, p.mese - 1, p.giorno, p.ore, p.minuti);
  // I secondi dell'istante non contano: lo scarto è sempre in minuti interi.
  return comeUtc - Math.floor(istante / minuto) * minuto;
}

/**
 * L'istante di `giorno` (AAAA-MM-GG) alle `minuti` dalla mezzanotte, nel fuso del salone.
 * `null` per un'ora che quel giorno non esiste (il cambio all'ora legale), per un giorno o un
 * fuso non validi. Un'ora che esiste due volte (il ritorno all'ora solare) è la prima, come fa
 * Postgres con `timestamp at time zone`.
 */
export function istanteNelFuso(giorno: string, minuti: number, fuso: string): Date | null {
  const data = leggiData(giorno);
  if (!data || testoData(data) !== giorno) return null;
  if (!Number.isInteger(minuti) || minuti < 0 || minuti >= minutiNelGiorno) return null;
  const comeUtc = Date.UTC(data.anno, data.mese - 1, data.giorno, 0, minuti);
  try {
    // L'istante cercato sta tra 14 ore prima e 12 ore dopo `comeUtc` (gli scarti vanno da -12 a
    // +14 ore) e lì dentro c'è al più un cambio dell'ora: gli scarti possibili sono quello di
    // appena prima e quello di appena dopo quella finestra. Si provano tutti e due e si tiene il
    // primo istante che, riletto nel fuso, dà proprio il giorno e l'ora chiesti. Con ±12 ore un
    // fuso come Pacific/Chatham (+13:45) perdeva l'ora del giorno in cui torna l'ora solare.
    const candidati = [
      comeUtc - scartoDelFuso(comeUtc - 15 * 60 * minuto, fuso),
      comeUtc - scartoDelFuso(comeUtc + 15 * 60 * minuto, fuso),
    ].sort((a, b) => a - b);
    for (const c of candidati) {
      const p = partiNelFuso(new Date(c), fuso);
      if (
        p.anno === data.anno &&
        p.mese === data.mese &&
        p.giorno === data.giorno &&
        p.ore * 60 + p.minuti === minuti
      ) {
        return new Date(c);
      }
    }
    return null;
  } catch {
    return null;
  }
}

export type OraAMano = { minuti: number } | { errore: 'vuota' | 'non_valida' | 'cinque_minuti' };

/** I testi degli errori dell'ora a mano. */
export const erroriOraAMano: Record<'vuota' | 'non_valida' | 'cinque_minuti', string> = {
  vuota: 'Scrivi l’ora, per esempio 9:30.',
  non_valida: 'Scrivi un’ora valida, per esempio 9:30.',
  cinque_minuti: 'Gli appuntamenti cominciano ogni 5 minuti: per esempio 9:30 o 9:35.',
};

/**
 * "9", "930", "0930", "9.30", "9:30", "9,30" → minuti dalla mezzanotte, a passi di 5 minuti. La
 * virgola perché la tastiera dei numeri di Android in italiano spesso ha solo quella.
 */
export function leggiOraAMano(testo: string): OraAMano {
  const t = testo.trim();
  if (!t) return { errore: 'vuota' };
  const parti = /^(\d{1,2})(?:[:.,]?(\d{2}))?$/.exec(t);
  if (!parti) return { errore: 'non_valida' };
  const ore = Number(parti[1]);
  const min = parti[2] === undefined ? 0 : Number(parti[2]);
  if (ore > 23 || min > 59) return { errore: 'non_valida' };
  if (min % 5 !== 0) return { errore: 'cinque_minuti' };
  return { minuti: ore * 60 + min };
}

/**
 * La scelta di "Chi viene?" per il server; `null` se manca o il nome nuovo ha errori.
 * `creaComunque` dopo "No, è un'altra persona" al telefono già noto.
 */
export function chiPerIlServer(scelta: SceltaChi | null, creaComunque = false): ChiViene | null {
  if (!scelta) return null;
  if (scelta.tipo !== 'nuovo') {
    return scelta.tipo === 'app'
      ? { tipo: 'app', clienteId: scelta.id }
      : { tipo: 'senza_app', schedaId: scelta.id };
  }
  const { valori } = controllaNomeNuovo(scelta.campi);
  if (!valori) return null;
  return { tipo: 'nuovo', ...valori, creaComunque };
}

export type BozzaNuovo = {
  chi: SceltaChi | null;
  servizioId: string | null;
  barbiereId: string | null;
  inizio: Date | null;
};

/** Il primo pezzo che manca per salvare, come lo dice il pulsante; `null` se c'è tutto. */
export function cosaManca(b: BozzaNuovo): string | null {
  if (!b.chi) return 'Scegli chi viene';
  if (b.chi.tipo === 'nuovo' && !chiPerIlServer(b.chi)) return 'Scrivi il nome del cliente';
  if (!b.servizioId) return 'Scegli il servizio';
  if (!b.barbiereId) return 'Scegli il barbiere';
  if (!b.inizio) return 'Scegli giorno e ora';
  return null;
}

/**
 * `?barbiere=…&inizio=…` dal tocco su uno spazio libero della griglia. Valori che non sono un
 * id o un istante a 5 minuti esatti si ignorano: la schermata parte vuota, mai con dati inventati.
 */
export function parametriNuovo(p: { barbiere?: unknown; inizio?: unknown }): {
  barbiereId: string | null;
  inizio: Date | null;
} {
  const barbiereId = typeof p.barbiere === 'string' ? parametroUuid(p.barbiere) : null;
  const letto = typeof p.inizio === 'string' ? leggiIstante(p.inizio) : null;
  const inizio = letto && letto.getTime() % (5 * minuto) === 0 ? letto : null;
  return { barbiereId, inizio };
}

/** "Taglio · 30 min · 18 €": la durata è quella del barbiere scelto, se ne ha una sua. */
export function testoServizio(nome: string, durataMinuti: number, prezzoCentesimi: number): string {
  return `${nome} · ${testoDurata(durataMinuti)} · ${testoPrezzoServizio(prezzoCentesimi)}`;
}

/** "Giovedì 17 dicembre · 17:30" nel fuso del salone; con l'anno se non è quello di adesso. */
export function testoQuando(inizio: Date, fuso: string, adesso: Date): string {
  const p = partiNelFuso(inizio, fuso);
  const anno = p.anno === partiNelFuso(adesso, fuso).anno ? '' : ` ${p.anno}`;
  return `${nomeGiorno(p.giornoSettimana)} ${p.giorno} ${nomeMese(p.mese)}${anno} · ${formattaOra(p.ore, p.minuti)}`;
}

/** Uno spazio toccato nella griglia: la colonna (barbiere e giorno) e il quarto d'ora. */
export type SpazioToccato = { barbiereId: string; giorno: string; minuti: number };

const quarto = 15;

/**
 * Il quarto d'ora toccato a `y` punti dall'inizio della colonna, che comincia a `da` minuti e
 * finisce ad `a`, con `perMinuto` punti per minuto. Sempre dentro la colonna.
 */
export function quartoToccato(y: number, perMinuto: number, da: number, a: number): number {
  if (!Number.isFinite(y) || !(perMinuto > 0)) return da;
  const m = da + Math.floor(y / perMinuto / quarto) * quarto;
  return Math.min(Math.max(m, da), Math.max(da, a - quarto));
}

/**
 * L'inizio da proporre per uno spazio toccato: il quarto d'ora nel fuso del salone; se è quello
 * che sta passando adesso, i prossimi 5 minuti; `null` se è già passato o non esiste quel giorno.
 */
export function inizioDelloSpazio(s: SpazioToccato, fuso: string, adesso: Date): Date | null {
  const inizio = istanteNelFuso(s.giorno, s.minuti, fuso);
  if (!inizio) return null;
  const ora = adesso.getTime();
  if (inizio.getTime() >= ora) return inizio;
  if (inizio.getTime() + quarto * minuto <= ora) return null;
  return new Date(Math.ceil(ora / (5 * minuto)) * 5 * minuto);
}
