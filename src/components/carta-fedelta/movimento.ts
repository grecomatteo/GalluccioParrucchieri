// Movimento della carta fedeltà: funzioni pure, senza React. Limiti e molle dai token
// (`tema.movimento.carta`), i dettagli dal prototipo approvato (design/prototipi/movimento/).
// Girano a ogni fotogramma sul thread dell'interfaccia: sono tutte worklet.
import { Easing, type WithSpringConfig } from 'react-native-reanimated';

import { tema } from '@/theme';

const carta = tema.movimento.carta;
const { inclinazioneMassima, timbro: durataTimbro } = carta;
const { aRiposo } = tema.cartaFedelta.riflesso;

/** Il dito si sposta di tanto in orizzontale prima che la carta lo segua; in verticale si scorre. */
export const AVVIO = 8;
/** Distanza dell'occhio dalla carta da 350, in punti. */
export const PROSPETTIVA = 1000;
/** Quanto l'ombra sta sotto la carta ferma. */
export const DISTANZA_OMBRA = 22;
/** Oltre il bordo l'inclinazione cresce ancora un poco, poi si ferma. */
const OLTRE_IL_BORDO = 1.4;

const molla = ({
  rigidita,
  smorzamento,
}: {
  rigidita: number;
  smorzamento: number;
}): WithSpringConfig => ({ stiffness: rigidita, damping: smorzamento, mass: 1 });

export const molle = {
  trascinamento: molla(carta.mollaTrascinamento),
  rilascio: molla(carta.mollaRilascio),
  giro: molla(carta.mollaGiro),
};

/** Segue il dito sempre meno, fino a `massimo`, senza mai fermarsi di colpo. */
export function freno(distanza: number, massimo: number): number {
  'worklet';
  return massimo * Math.tanh(distanza / massimo);
}

/** Gradi verso il punto (px, py) della carta: `x` attorno all'asse orizzontale, `y` al verticale. */
export function inclinazione(px: number, py: number, larghezza: number, altezza: number) {
  'worklet';
  const limita = (v: number) => Math.max(-OLTRE_IL_BORDO, Math.min(OLTRE_IL_BORDO, v));
  return {
    x: -limita((2 * py) / altezza - 1) * inclinazioneMassima.verticale,
    y: limita((2 * px) / larghezza - 1) * inclinazioneMassima.orizzontale,
  };
}

/** Quale faccia guarda chi tiene la carta. Su Android `backfaceVisibility` da solo non basta. */
export function latoVisibile(gradi: number): 'fronte' | 'retro' {
  'worklet';
  return Math.cos((gradi * Math.PI) / 180) >= 0 ? 'fronte' : 'retro';
}

/** Dove sta la luce lungo la carta, da 0 a 1, dallo spostamento e dall'inclinazione. */
export function posizioneLuce(x: number, gradiX: number, gradiY: number): number {
  'worklet';
  return aRiposo + gradiY * 0.032 + x * 0.002 - gradiX * 0.012;
}

/** L'ombra segue la carta un po' meno di quanto si muove, dalla parte opposta all'inclinazione. */
export function posizioneOmbra(x: number, y: number, gradiX: number, gradiY: number, giro = 0) {
  'worklet';
  return {
    x: x * 0.92 - gradiY * 1.3,
    y: y * 0.92 + DISTANZA_OMBRA + gradiX * 1.1,
    scala: 1 - Math.abs(gradiY) / 320,
    // Di taglio la carta è una linea: l'ombra si stringe con lei.
    larga: Math.abs(Math.cos((giro * Math.PI) / 180)),
  };
}

/** Al più tanti timbri nuovi battono: gli altri sono già sulla carta. */
export const MASSIMO_BATTUTE = 3;
/** Tra l'inizio di un timbro e il successivo. */
const PASSO = tema.movimento.normale;
/** Momento, sulla durata, in cui il timbro tocca la carta. */
const CONTATTO = 0.55;
const curvaTimbro = Easing.bezier(0.2, 0.9, 0.3, 1.2).factory();
/** Contraccolpo della carta a ogni timbro, in velocità iniziale della molla. */
export const contraccolpo = { inclinazione: -70, spostamento: 60 };

export function durataBattute(quanti: number): number {
  return quanti > 0 ? (quanti - 1) * PASSO + durataTimbro : 0;
}

/** Avanzamento, da 0 a 1, del timbro nuovo numero `indice` all'istante `t` (ms). */
export function avanzamentoTimbro(t: number, indice: number): number {
  'worklet';
  return Math.max(0, Math.min(1, (t - indice * PASSO) / durataTimbro));
}

/** Quanti timbri nuovi hanno già toccato la carta all'istante `t`. */
export function timbriPosati(t: number, quanti: number): number {
  'worklet';
  let posati = 0;
  for (let i = 0; i < quanti; i++) if (avanzamentoTimbro(t, i) >= CONTATTO) posati++;
  return posati;
}

const ENTRA = { scala: 2.3, gradi: -18, opacita: 0 };
const TOCCA = { scala: 0.9, gradi: 4, opacita: 1 };
const POSATO = { scala: 1, gradi: 0, opacita: 1 };

/** Il timbro entra grande e ruotato, schiaccia la carta e si posa dritto. */
export function battito(avanzamento: number) {
  'worklet';
  const p = Math.max(0, Math.min(1, avanzamento));
  const [da, a, q] =
    p <= CONTATTO
      ? [ENTRA, TOCCA, curvaTimbro(p / CONTATTO)]
      : [TOCCA, POSATO, curvaTimbro((p - CONTATTO) / (1 - CONTATTO))];
  return {
    scala: da.scala + (a.scala - da.scala) * q,
    gradi: da.gradi + (a.gradi - da.gradi) * q,
    opacita: Math.min(1, da.opacita + (a.opacita - da.opacita) * q),
  };
}

/** L'ora in ms, anche dai gesti sul thread dell'interfaccia. */
export function adesso(): number {
  'worklet';
  return Date.now();
}
