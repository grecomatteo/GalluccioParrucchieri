// Regia dell'apertura: tempi, curve e movimento di ogni pezzo del logo. I numeri principali vengono
// dai token (`tema.movimento.apertura`); quelli di dettaglio dal prototipo approvato
// (design/prototipi/movimento/, tempi × 0,8), riportati qui una volta sola.
// Tutto ciò che gira a ogni fotogramma è un worklet: calcola trasformazioni e opacità delle View
// che contengono i pezzi, mai i tracciati SVG (vedi docs/adr/0004-animazioni-dell-apertura.md).
import { Easing } from 'react-native-reanimated';

import { datiLogo } from '@/components/logo/logo-dati';
import { tema } from '@/theme';

const apertura = tema.movimento.apertura;

/** Quando il logo comincia a salire verso l'intestazione, nelle due versioni. */
export const inizioUscita = {
  completa: apertura.durataCompleta - apertura.uscita,
  media: apertura.durataMedia - apertura.uscita,
} as const;

/**
 * La versione media rigioca la composizione della completa a velocità doppia (forbici, righe,
 * nome, puntini, sottotitolo: tutto in 880 ms), senza caricamento sotto il logo.
 */
export const velocitaMedia = 2;
export const durataUscita = apertura.uscita;

/**
 * Il riflesso della media è più rapido di quello della completa (576 ms), che terrebbe fermo il logo
 * troppo a lungo, e finisce prima che il logo salga: un riflesso fermo a metà si vedrebbe.
 */
const durataRiflessoMedia = 360;
export const riflesso = {
  inizioCompleta: apertura.riflesso.inizio as number,
  durata: apertura.riflesso.durata as number,
  /** Nella media il riflesso passa mentre il logo finisce di comporsi. */
  inizioMedia: apertura.durataMedia - apertura.uscita - durataRiflessoMedia,
  durataMedia: durataRiflessoMedia,
  inclinazione: apertura.riflesso.inclinazione as number,
  colore: apertura.riflesso.colore as string,
};

/** Il caricamento compare e si avvia da qui. */
export const inizioCaricamento = 280;

export const curve = {
  standard: Easing.bezier(0.2, 0.8, 0.2, 1).factory(),
  uscitaDolce: Easing.bezier(0, 0, 0.58, 1).factory(),
  riflesso: Easing.bezier(0.4, 0, 0.2, 1).factory(),
  uscita: Easing.bezier(...apertura.curvaUscita).factory(),
  avantiIndietro: Easing.bezier(0.42, 0, 0.58, 1).factory(),
};

export function avanzamento(t: number, inizio: number, durata: number): number {
  'worklet';
  return Math.min(1, Math.max(0, (t - inizio) / durata));
}

/** Interpolazione a tratti tra fotogrammi chiave [posizione, valore]. */
export function chiavi(p: number, punti: readonly (readonly [number, number])[]): number {
  'worklet';
  for (let i = 1; i < punti.length; i++) {
    const [p1, v1] = punti[i]!;
    const [p0, v0] = punti[i - 1]!;
    if (p <= p1) return v0 + ((v1 - v0) * (p - p0)) / (p1 - p0 || 1);
  }
  return punti[punti.length - 1]![1];
}

type Riquadro = { x: number; y: number; larghezza: number; altezza: number };
export type Parte = { d: string; riquadro: Riquadro };
type Gruppo = keyof typeof datiLogo.gruppi;

/** Stile animato di un pezzo all'istante t (ms); `k` porta le unità del disegno in punti. */
export type MotoPezzo = (t: number, k: number) => Record<string, unknown>;

/** Quale immagine già pronta disegna il pezzo sul telefono (scripts/apertura-png.js). */
export type ChiaveImmagine =
  | {
      gruppo: 'elementi-1' | 'elementi-2' | 'elementi-3' | 'elementi-4' | 'elementi-5';
      indice: number;
    }
  | 'sottotitolo'
  | 'riflesso';

export type Pezzo = {
  chiave: string;
  parti: readonly Parte[];
  immagine: ChiaveImmagine;
  /** Perno di rotazione e scala, in unità del disegno (960 × 632). */
  perno: readonly [number, number];
  moto: MotoPezzo;
};

const parti = (gruppo: Gruppo) => datiLogo.gruppi[gruppo] as readonly Parte[];
const centro = (r: Riquadro) => [r.x + r.larghezza / 2, r.y + r.altezza / 2] as const;
/** Una scala a 0 sparisce del tutto e su alcuni Android sfarfalla: si parte da un filo. */
const minimo = 0.001;

/** Le forbici laterali sono del tutto visibili al 60% della loro apertura. */
const pienaDa = 0.6;

function forbici(): Pezzo[] {
  const [centrale, ...laterali] = parti('elementi-5');
  const r = centrale!.riquadro;
  return [
    {
      chiave: 'forbice-centrale',
      parti: [centrale!],
      immagine: { gruppo: 'elementi-5', indice: 0 },
      perno: [r.x + r.larghezza / 2, r.y + r.altezza],
      // 0 – 370: sale e compare.
      moto: (t, k) => {
        'worklet';
        const p = curve.standard(avanzamento(t, 0, 368));
        return {
          opacity: p,
          transform: [{ translateY: 26 * (1 - p) * k }, { scale: 0.84 + 0.16 * p }],
        };
      },
    },
    ...laterali.map((parte, i): Pezzo => {
      const verso = i === 0 ? 1 : -1;
      return {
        chiave: `forbice-laterale-${i}`,
        parti: [parte],
        immagine: { gruppo: 'elementi-5', indice: i + 1 },
        // Il perno comune delle forbici, sul disegno.
        perno: [480, 286],
        // 220 – 800: si aprono a ventaglio con un piccolo rimbalzo.
        moto: (t) => {
          'worklet';
          const p = curve.uscitaDolce(avanzamento(t, 224, 576));
          const gradi =
            chiavi(p, [
              [0, 40],
              [0.6, -6],
              [0.82, 2],
              [1, 0],
            ]) * verso;
          return { opacity: Math.min(1, p / pienaDa), transform: [{ rotate: `${gradi}deg` }] };
        },
      };
    }),
  ];
}

/** Righe che si allargano dal centro: quella sotto le forbici (660) e la decorazione in basso (1440). */
function righe(gruppo: 'elementi-1' | 'elementi-4', inizio: number): Pezzo[] {
  return parti(gruppo).map((parte, i) => ({
    chiave: `${gruppo}-${i}`,
    parti: [parte],
    immagine: { gruppo, indice: i },
    perno: centro(parte.riquadro),
    moto: (t) => {
      'worklet';
      const p = curve.standard(avanzamento(t, inizio, 320));
      return { transform: [{ scaleX: Math.max(p, minimo) }] };
    },
  }));
}

/** 760 – 1480: il nome sale lettera per lettera. */
function lettere(): Pezzo[] {
  return parti('elementi-2').map((parte, i) => {
    const inizio = 760 + i * apertura.ritardoTraLettere;
    return {
      chiave: `lettera-${i}`,
      parti: [parte],
      immagine: { gruppo: 'elementi-2', indice: i },
      perno: centro(parte.riquadro),
      moto: (t, k) => {
        'worklet';
        const p = curve.standard(avanzamento(t, inizio, 304));
        return { opacity: p, transform: [{ translateY: 20 * (1 - p) * k }] };
      },
    };
  });
}

/** I tre puntini ai lati del nome e sotto: crescono uno dopo l'altro con un piccolo rimbalzo. */
function puntini(): Pezzo[] {
  return parti('elementi-3').map((parte, i) => ({
    chiave: `puntino-${i}`,
    parti: [parte],
    immagine: { gruppo: 'elementi-3', indice: i },
    perno: centro(parte.riquadro),
    moto: (t) => {
      'worklet';
      const p = curve.uscitaDolce(avanzamento(t, 1200 + i * 48, 256));
      const s = chiavi(p, [
        [0, 0],
        [0.6, 1.5],
        [1, 1],
      ]);
      return { transform: [{ scale: Math.max(s, minimo) }] };
    },
  }));
}

/** 1360 – 1680: "L.G. Hair Style" entra tutto insieme. */
function sottotitolo(): Pezzo {
  return {
    chiave: 'sottotitolo',
    parti: parti('elementi-6'),
    immagine: 'sottotitolo',
    perno: [0, 0],
    moto: (t, k) => {
      'worklet';
      const p = curve.standard(avanzamento(t, 1360, 320));
      return { opacity: p, transform: [{ translateY: 10 * (1 - p) * k }] };
    },
  };
}

/** Tutti i pezzi, nell'ordine di disegno del file SVG. */
export const pezziApertura: readonly Pezzo[] = [
  ...righe('elementi-1', 656),
  ...lettere(),
  ...puntini(),
  ...righe('elementi-4', 1440),
  ...forbici(),
  sottotitolo(),
];

/** Fine della composizione del logo: da qui in poi i pezzi sono fermi. */
export const fineComposizione = 1760;
