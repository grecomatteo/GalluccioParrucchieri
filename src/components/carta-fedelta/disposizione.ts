// Misure della carta fedeltà, senza React. La carta è un disegno: tutto scala insieme con la sua
// larghezza, partendo dalle misure dei token (carta da 350).
import { misuraLogo } from '@/components/logo';
import { tema } from '@/theme';

const carta = tema.cartaFedelta;

/** Quanti timbri stanno in una riga sola. */
const IN_UNA_RIGA = 5;

/** I timbri divisi in righe: una fino a 5, due da 6 in su, la prima mai più corta. */
export function righeTimbri(n: number): number[] {
  if (!Number.isFinite(n) || n < 1) return [];
  if (n <= IN_UNA_RIGA) return [n];
  const prima = Math.ceil(n / 2);
  return [prima, n - prima];
}

/** Larghezza media di una maiuscola di Barlow, in misure del font, con un po' di margine. */
const MAIUSCOLA = 0.68;

/**
 * Spaziatura del nome, in punti: quella delle etichette, più stretta quando la parola più lunga
 * non starebbe nello spazio e andrebbe a capo a metà ("Massimiliano" sulla carta da 240).
 */
export function spaziaturaNome(nome: string, misura: number, spazio: number): number {
  const { fontSize = misura, letterSpacing = 0 } = tema.testo.etichetta.stile;
  const piena = (letterSpacing * misura) / fontSize;
  const lettere = Math.max(...nome.split(/\s+/).map((parola) => parola.length));
  if (lettere === 0) return piena;
  return Math.min(piena, Math.max(0, spazio / lettere - MAIUSCOLA * misura));
}

export type MisureCarta = {
  /** Rispetto alla carta da 350. */
  scala: number;
  larghezza: number;
  altezza: number;
  raggio: number;
  margine: { orizzontale: number; verticale: number };
  logo: { larghezza: number; altezza: number };
  timbro: number;
  distanza: { orizzontale: number; verticale: number };
  /** Lato del QR sul retro, mai sotto il minimo per leggerlo; `null` se lì non ci sta. */
  qr: number | null;
  /** Larghezza che resta alle scritte del retro accanto al QR. */
  accantoAlQr: number;
};

/** Attorno al QR restano almeno questi punti sopra e sotto. */
const ARIA_QR = tema.spazio.xs;
/** Sotto questa larghezza accanto al QR non sta più nemmeno "-20%". */
const MINIMO_ACCANTO_AL_QR = 60;

export function misureCarta(larghezza: number): MisureCarta {
  const scala = larghezza / carta.larghezza;
  const altezza = Math.round(carta.altezza * scala);
  const margine = {
    orizzontale: carta.margine.orizzontale * scala,
    verticale: carta.margine.verticale * scala,
  };
  const logo = misuraLogo('cartaFedelta');
  const lato = Math.max(carta.qr, carta.qr * scala);
  const accantoAlQr = larghezza - lato - 2 * margine.orizzontale - tema.spazio.s;
  const ciSta = altezza - 2 * ARIA_QR >= lato && accantoAlQr >= MINIMO_ACCANTO_AL_QR;
  return {
    scala,
    larghezza,
    altezza,
    raggio: carta.raggio * scala,
    margine,
    logo: { larghezza: logo.larghezza * scala, altezza: logo.altezza * scala },
    timbro: carta.timbro * scala,
    distanza: {
      orizzontale: carta.distanzaTimbri.orizzontale * scala,
      verticale: carta.distanzaTimbri.verticale * scala,
    },
    qr: ciSta ? lato : null,
    accantoAlQr,
  };
}
