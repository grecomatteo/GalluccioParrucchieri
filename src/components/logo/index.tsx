// Logo di Galluccio Parrucchieri, vettoriale e senza fondo: nessun riquadro attorno.
// I tracciati arrivano da logo-dati.ts, generato da design/logo/ con `npm run logo`.
// Sempre il logo completo, mai ritagliato (DESIGN.md); le misure sono quelle dei token.
import { useEffect, useRef, type ComponentRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { registraArrivo, useAperturaInCorso } from '@/lib/avvio/arrivo';
import { tema, type NomeColore } from '@/theme';

import { datiLogo } from './logo-dati';

export const variantiLogo = {
  /** Su fondo scuro: il colore del marchio. */
  oro: 'oro',
  /** Su fondo oro (carta fedeltà). */
  nero: 'suOro',
  /** Su foto o fondi dove l'oro non si legge. */
  bianco: 'testo',
} as const satisfies Record<string, NomeColore>;

export type VarianteLogo = keyof typeof variantiLogo;

/** Dove compare il logo: la misura viene da `tema.logo`, mai scritta nella schermata. */
export type PostoLogo =
  | 'apertura'
  | 'benvenuto'
  | 'intestazioneHome'
  | 'fondoHome'
  | 'cartaFedelta'
  | 'barraLaterale'
  | 'barraAlta';

const RAPPORTO = datiLogo.altezza / datiLogo.larghezza;

/** Larghezza e altezza del logo in un posto, rispettando le proporzioni del disegno. */
export function misuraLogo(posto: PostoLogo): { larghezza: number; altezza: number } {
  const voce = tema.logo[posto] as { larghezza?: number; altezza?: number };
  if (voce.larghezza !== undefined) {
    return { larghezza: voce.larghezza, altezza: voce.larghezza * RAPPORTO };
  }
  if (voce.altezza !== undefined) {
    return { larghezza: voce.altezza / RAPPORTO, altezza: voce.altezza };
  }
  throw new Error(`Manca la misura del logo per "${posto}" in design/tokens.json`);
}

/** Ordine di disegno dei gruppi, come nel file SVG. */
export const gruppiLogo = [
  'elementi-1',
  'elementi-2',
  'elementi-3',
  'elementi-4',
  'elementi-5',
  'elementi-6',
] as const satisfies readonly (keyof typeof datiLogo.gruppi)[];

type PropsLogo = {
  posto: PostoLogo;
  variante?: VarianteLogo;
  /** Nascosto allo screen reader quando accanto c'è già il nome del salone. */
  decorativo?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * È il logo su cui si posa l'apertura (intestazione della Home, barra in alto): resta nascosto
   * mentre l'apertura copre la schermata, e le dice dove si trova (src/lib/avvio/arrivo.ts).
   */
  arrivoApertura?: boolean;
};

export function Logo({
  posto,
  variante = 'oro',
  decorativo = false,
  style,
  testID,
  arrivoApertura = false,
}: PropsLogo) {
  const { larghezza, altezza } = misuraLogo(posto);
  const vista = useRef<ComponentRef<typeof View>>(null);
  const aperturaInCorso = useAperturaInCorso();

  useEffect(() => {
    if (!arrivoApertura) return;
    return registraArrivo(
      () =>
        new Promise((risolvi) => {
          const corrente = vista.current;
          if (!corrente) return risolvi(null);
          corrente.measureInWindow((x, y, l, a) =>
            risolvi(l > 0 ? { x, y, larghezza: l, altezza: a } : null),
          );
        }),
    );
  }, [arrivoApertura]);

  // L'accessibilità sta sul contenitore: sul sito React Native SVG passerebbe le props al DOM così come sono.
  return (
    <View
      ref={vista}
      testID={testID}
      // Mai più largo del suo contenitore: su uno schermo strettissimo (il sito con lo zoom al
      // 200%, 195 punti) il logo del benvenuto, largo 200, usciva dai bordi (prova 0.2.0, P4).
      // Si restringe intero, nelle sue proporzioni.
      style={[
        { width: larghezza, maxWidth: '100%', aspectRatio: larghezza / altezza },
        style,
        arrivoApertura && aperturaInCorso ? { opacity: 0 } : null,
      ]}
      accessible={!decorativo}
      accessibilityRole={decorativo ? undefined : 'image'}
      accessibilityLabel={decorativo ? undefined : 'Galluccio Parrucchieri'}
      aria-hidden={decorativo || undefined}
      importantForAccessibility={decorativo ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={decorativo}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${datiLogo.larghezza} ${datiLogo.altezza}`}>
        <G fill={tema.colori[variantiLogo[variante]]}>
          {gruppiLogo.map((gruppo) => (
            <G key={gruppo}>
              {datiLogo.gruppi[gruppo].map((parte, indice) => (
                <Path key={indice} d={parte.d} />
              ))}
            </G>
          ))}
        </G>
      </Svg>
    </View>
  );
}
