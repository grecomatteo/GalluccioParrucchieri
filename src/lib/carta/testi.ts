// Le frasi attorno alla carta (quelle scritte sulla carta sono in
// src/components/carta-fedelta/testi.ts). Al cliente si dice "timbro" e "sconto", mai "punto" o
// "premio" (docs/spec/tappa-4-fedelta.md, "Compliance").
import { contaTimbri, fraseSconto, timbriMancanti } from '@/components/carta-fedelta/testi';
import { giornoEsteso, tesseraData } from '@/lib/appuntamenti/testi';
import { partiNelFuso } from '@/lib/salone/fuso';

import { scontoMostrato, timbriMostrati, type Carta, type Sconto } from './lettura';

export { contaTimbri };

const SPAZIO_FISSO = '\u00a0';

/** "il 20% di sconto …", ma "l’8%" e "l’11%": l'articolo segue come si legge il numero. */
export function loSconto(sconto: Sconto): string {
  const articolo = /^(8\d?|11)$/.test(String(sconto.sconto)) ? 'l’' : 'il ';
  return `${articolo}${fraseSconto(sconto)}`;
}

/** Sotto la carta: quanto manca, o che cosa c'è di pronto. */
export function fraseCarta(carta: Carta): string {
  const quanti = carta.pronti.length;
  if (quanti > 1)
    return `Hai ${quanti} sconti pronti. Il primo è ${loSconto(scontoMostrato(carta))}`;
  if (quanti === 1) return `Hai ${loSconto(scontoMostrato(carta))} Usalo in salone.`;
  const mancano = timbriMancanti(timbriMostrati(carta), carta.totale);
  return `Ancora ${contaTimbri(mancano)} e hai ${loSconto(carta.sconto)}`;
}

/** A carta piena va detto prima, non scoperto dopo (T4-01). */
export function frasePiena(carta: Carta): string {
  const cosa = carta.pronti.length > 1 ? 'gli sconti' : 'lo sconto';
  return `La carta è piena. Finché non usi ${cosa}, i nuovi tagli non danno timbri.`;
}

/** La riga nella conferma della prenotazione. */
export function rigaConfermaCarta(carta: Carta): string {
  if (carta.pronti.length > 0) return 'Hai uno sconto pronto: usalo in salone.';
  return `Ancora ${contaTimbri(timbriMancanti(timbriMostrati(carta), carta.totale))} allo sconto.`;
}

/** "Gio 19 nov", con l'anno se non è questo. Gli spazi non vanno a capo: la data resta intera. */
export function quandoTaglio(inizio: Date, fuso: string, adesso: Date): string {
  const { giorno, numero, mese } = tesseraData(inizio, fuso);
  const anno = partiNelFuso(inizio, fuso).anno;
  const testo = [giorno, numero, mese.toLowerCase()].join(SPAZIO_FISSO);
  return anno === partiNelFuso(adesso, fuso).anno ? testo : `${testo}${SPAZIO_FISSO}${anno}`;
}

/** Quello che lo screen reader dice del pulsante "Riprenota" di una riga. */
export function etichettaRiprenota(
  a: { servizio: { nome: string }; barbiere: { nome: string }; inizio: Date },
  fuso: string,
  adesso: Date,
): string {
  const giorno = giornoEsteso(a.inizio, fuso, adesso).toLowerCase();
  return `Riprenota ${a.servizio.nome} con ${a.barbiere.nome}, taglio di ${giorno}`;
}
