// Unico punto di ingresso del design system nel codice: `import { tema } from '@/theme'`.
// Riprende design/tokens.json (mai copiato a mano) e lo espone con nomi in camelCase.
import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions, type TextStyle } from 'react-native';

import { curvaBezier, mappaChiavi, ombraCss } from './conversioni';
import { testo, type NomeStile } from './testo';
import { token } from './token';

const colori = mappaChiavi(token.colore, (voce) => voce.valore);

function passo(indice: number): number {
  const valore = token.spazio.scala[indice];
  if (valore === undefined) throw new Error(`Manca il passo ${indice} nella scala degli spazi`);
  return valore;
}

const spazio = {
  scala: token.spazio.scala,
  ...mappaChiavi(
    {
      'margine-schermata': token.spazio['margine-schermata'],
      'dentro-un-gruppo': token.spazio['dentro-un-gruppo'],
      'tra-gruppi': token.spazio['tra-gruppi'],
      'tra-sezioni-larga': token.spazio['tra-sezioni-larga'],
      'tra-sezioni-pubblica': token.spazio['tra-sezioni-pubblica'],
      'sopra-un-titolo-di-sezione': token.spazio['sopra-un-titolo-di-sezione'],
    },
    (valore) => valore,
  ),
  // Passi della scala con un nome, per non scrivere numeri nei componenti.
  xxs: passo(0),
  xs: passo(1),
  s: passo(2),
  m: passo(3),
  l: passo(4),
  xl: passo(5),
  xxl: passo(6),
} as const;

const { apertura, carta, curva, nota: _notaMovimento, ...durate } = token.movimento;

const movimento = {
  ...mappaChiavi(durate, (valore) => valore),
  curva: curvaBezier(curva),
  apertura: {
    ...mappaChiavi(
      {
        'durata-completa': apertura['durata-completa'],
        'durata-media': apertura['durata-media'],
        uscita: apertura.uscita,
        'ritardo-tra-lettere': apertura['ritardo-tra-lettere'],
      },
      (valore) => valore,
    ),
    curvaUscita: curvaBezier(apertura['curva-uscita']),
    riflesso: mappaChiavi(apertura.riflesso, (valore) => valore),
    caricamento: mappaChiavi(apertura.caricamento, (valore) => valore),
  },
  carta: {
    spostamentoMassimo: carta['spostamento-massimo'],
    inclinazioneMassima: carta['inclinazione-massima'],
    mollaRilascio: carta['molla-rilascio'],
    mollaTrascinamento: carta['molla-trascinamento'],
    mollaGiro: carta['molla-giro'],
    timbro: carta.timbro,
  },
};

const { nota: _notaLogo, ...logo } = token.logo;
const { nota: _notaOpacita, ...opacita } = token.opacita;
const {
  larga: cartaLarga,
  margine: cartaMargine,
  'distanza-timbri': cartaDistanzaTimbri,
  riflesso: cartaRiflesso,
  fondo: _fondoCarta,
  retro: _retroCarta,
  nota: _notaCarta,
  ...cartaMisure
} = token['carta-fedelta'];
const { nota: _notaAgenda, ...agenda } = token.agenda;
const { nota: _notaVetro, ...vetro } = token.vetro;

export const tema = {
  colori,
  testo,
  spazio,
  raggio: mappaChiavi(token.raggio, (valore) => valore),
  misura: mappaChiavi(token.misura, (valore) => valore),
  movimento,
  ombra: { sospeso: [ombraCss(token.ombra.sospeso)] },
  opacita: mappaChiavi(opacita, (valore) => valore),
  logo: mappaChiavi(logo, (valore) => valore),
  cartaFedelta: {
    ...mappaChiavi(cartaMisure, (valore) => valore),
    margine: cartaMargine,
    distanzaTimbri: cartaDistanzaTimbri,
    riflesso: mappaChiavi(cartaRiflesso, (valore) => valore),
    larga: cartaLarga,
  },
  agenda: mappaChiavi(agenda, (valore) => valore),
  vetro: mappaChiavi(vetro, (valore) => valore),
  larghezza: {
    compattaFinoA: token.larghezza.compatta['fino-a'],
    mediaDa: token.larghezza.media.da,
    largaDa: token.larghezza.larga.da,
    menuInBasso: token.larghezza['menu-in-basso'].massima,
    barraLaterale: token.larghezza['barra-laterale'].larghezza,
    colonnaMedia: token.larghezza['colonna-media'].massima,
    contenuto: token.larghezza.contenuto.massima,
    lettura: token.larghezza.lettura.massima,
    // Per una zona che scorre e ha i margini dentro: la colonna resta larga `lettura`.
    letturaConMargini: token.larghezza.lettura.massima + 2 * token.spazio['margine-schermata'],
    segmenti: token.larghezza.segmenti.massima,
  },
} as const;

export type Tema = typeof tema;
export type NomeColore = keyof Tema['colori'];
export type { NomeStile } from './testo';
export { altezzaRiga, riduzioneTitolo, senzaSpaziatura, stileTestoRidotto } from './testo';

export type Fascia = 'compatta' | 'media' | 'larga';

/** Fascia di larghezza per una misura in punti (DESIGN.md, "Schermate che si adattano"). */
export function fasciaDiLarghezza(larghezza: number): Fascia {
  if (larghezza >= tema.larghezza.largaDa) return 'larga';
  if (larghezza >= tema.larghezza.mediaDa) return 'media';
  return 'compatta';
}

/**
 * Fascia della finestra corrente; cambia da sola quando si gira il telefono o si allarga la
 * finestra. Sul sito la pagina statica è generata senza finestra: fino al montaggio si risponde
 * `compatta`, come nell'HTML, così React non trova differenze quando la riprende (errore 418).
 */
export function useLarghezza(): Fascia {
  const { width } = useWindowDimensions();
  const montata = usePaginaMontata();
  return montata ? fasciaDiLarghezza(width) : 'compatta';
}

/**
 * Larghezza della finestra in punti e scala del testo di sistema. La larghezza è `null` sul sito
 * mentre React riprende l'HTML statico (generato senza finestra): uno stile calcolato dalla
 * larghezza va dato solo dopo, altrimenti l'HTML ripreso resta con lo stile del server.
 */
export function useFinestra(): { larghezza: number | null; scalaTesto: number } {
  const { width, fontScale } = useWindowDimensions();
  const montata = usePaginaMontata();
  return { larghezza: montata ? width : null, scalaTesto: fontScale };
}

const nessunaIscrizione = () => () => undefined;
const sempreVero = () => true;

/**
 * Falso solo nell'HTML statico del sito e nel primo disegno che lo riprende (React usa il terzo
 * argomento, poi ridisegna con il vero). Serve anche alle pagine pubbliche con l'id nell'indirizzo
 * (`/lavori/<id>`): il loro unico HTML è fatto senza sapere quale id avranno.
 */
export function usePaginaMontata(): boolean {
  return useSyncExternalStore(nessunaIscrizione, sempreVero, () => Platform.OS !== 'web');
}

/**
 * Proprietà da dare a un `<Text>` per uno stile del tema: lo stile e, solo per i titoli
 * grandi, il tetto alla crescita con il testo di sistema.
 */
export function propsTesto(nome: NomeStile) {
  const { stile, scalaMassima } = tema.testo[nome];
  return scalaMassima === undefined
    ? { style: stile }
    : { style: stile, maxFontSizeMultiplier: scalaMassima };
}

/**
 * Lo stile per un campo a riga singola: senza interlinea. Su iPhone un `TextInput` con `lineHeight`
 * più alta del carattere scrive in fondo alla riga invece che al centro (0.3.0-P20); l'altezza del
 * campo la dà già `minHeight`. Nei campi a più righe l'interlinea serve: lì va `propsTesto`.
 *
 * Su iPhone il cursore si appoggia all'ultima lettera, e questo carattere non ha quasi margine: un
 * filo di spazio tra le lettere lo stacca (0.3.0-P27).
 */
export function stileCampo(nome: NomeStile): TextStyle {
  const { lineHeight: _, ...stile } = tema.testo[nome].stile;
  return Platform.OS === 'ios' ? { ...stile, letterSpacing: staccoCursore } : stile;
}

const staccoCursore = 0.5;
