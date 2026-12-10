// Unico punto di ingresso del design system nel codice: `import { tema } from '@/theme'`.
// Riprende design/tokens.json (mai copiato a mano) e lo espone con nomi in camelCase.
import { useWindowDimensions } from 'react-native';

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
        'durata-breve': apertura['durata-breve'],
        uscita: apertura.uscita,
        'ritardo-tra-lettere': apertura['ritardo-tra-lettere'],
      },
      (valore) => valore,
    ),
    curvaUscita: curvaBezier(apertura['curva-uscita']),
    riflesso: mappaChiavi(apertura.riflesso, (valore) => valore),
    caricamento: mappaChiavi(apertura.caricamento, (valore) => valore),
  },
  carta: mappaChiavi(carta, (valore) => valore),
};

const { nota: _notaLogo, ...logo } = token.logo;

export const tema = {
  colori,
  testo,
  spazio,
  raggio: mappaChiavi(token.raggio, (valore) => valore),
  misura: mappaChiavi(token.misura, (valore) => valore),
  movimento,
  ombra: { sospeso: [ombraCss(token.ombra.sospeso)] },
  logo: mappaChiavi(logo, (valore) => valore),
  cartaFedelta: mappaChiavi(token['carta-fedelta'], (valore) => valore),
  larghezza: {
    compattaFinoA: token.larghezza.compatta['fino-a'],
    mediaDa: token.larghezza.media.da,
    largaDa: token.larghezza.larga.da,
    colonnaCliente: token.larghezza['colonna-cliente'].massima,
  },
} as const;

export type Tema = typeof tema;
export type NomeColore = keyof Tema['colori'];
export type { NomeStile } from './testo';

export type Fascia = 'compatta' | 'media' | 'larga';

/** Fascia di larghezza per una misura in punti (DESIGN.md, "Schermate che si adattano"). */
export function fasciaDiLarghezza(larghezza: number): Fascia {
  if (larghezza >= tema.larghezza.largaDa) return 'larga';
  if (larghezza >= tema.larghezza.mediaDa) return 'media';
  return 'compatta';
}

/** Fascia della finestra corrente; cambia da sola quando si gira il telefono. */
export function useLarghezza(): Fascia {
  return fasciaDiLarghezza(useWindowDimensions().width);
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
