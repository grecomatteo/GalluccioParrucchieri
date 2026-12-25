// Vetro della barra del menu sul sito: `backdrop-filter` del browser, senza librerie. Un browser che
// non lo conosce mostra la sola tinta. Le altre piattaforme sono in index.tsx.
import type { ReactElement } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { tema } from '@/theme';

import type { PropsSottoIlVetro, PropsVetro } from './index';

export type { PropsSottoIlVetro, PropsVetro };

export function SottoIlVetro({ children }: PropsSottoIlVetro): ReactElement {
  return children;
}

const { sfocaturaSito, saturazioneSito } = tema.vetro;
const sfocatura = {
  backdropFilter: `blur(${sfocaturaSito}px) saturate(${saturazioneSito})`,
} as unknown as ViewStyle;

export function Vetro(_props: PropsVetro) {
  return (
    <View
      testID="vetro"
      aria-hidden
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: tema.raggio.pillola,
          borderWidth: 1,
          borderColor: tema.colori.bordoVetro,
          backgroundColor: tema.colori.vetro,
        },
        sfocatura,
      ]}
    />
  );
}
