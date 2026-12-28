// Card evidenziata: fondo oro, una sola per schermata (prossimo appuntamento).
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsCardEvidenziata = {
  etichetta: string;
  titolo: string;
  /** Come lo screen reader dice il titolo, se scritto per esteso è più chiaro (date abbreviate). */
  etichettaTitolo?: string;
  sottotitolo?: string;
  /** Azioni della card (pillole scure). */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function CardEvidenziata({
  etichetta,
  titolo,
  etichettaTitolo,
  sottotitolo,
  children,
  style,
  testID,
}: PropsCardEvidenziata) {
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: tema.colori.oro,
          borderRadius: tema.raggio.card,
          padding: tema.spazio.l,
          gap: tema.spazio.xs,
        },
        style,
      ]}
    >
      <Etichetta colore="suOro">{etichetta}</Etichetta>
      <Testo
        stile="titoloM"
        colore="suOro"
        accessibilityRole="header"
        accessibilityLabel={etichettaTitolo}
        // Dentro una schermata che ha già il suo titolo: sul sito è un'intestazione di secondo livello.
        {...ariaSito({ 'aria-level': 2 })}
      >
        {titolo}
      </Testo>
      {sottotitolo ? (
        <Testo stile="riga" colore="suOro">
          {sottotitolo}
        </Testo>
      ) : null}
      {children ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: tema.spazio.xs,
            marginTop: tema.spazio.s,
          }}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

/** Altezza della sagoma: una card con etichetta, titolo, una riga e le azioni. */
export const altezzaSkeletonCard = tema.misura.pulsantePrincipale * 4;

export function CardEvidenziataSkeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <GruppoSkeleton etichetta="Caricamento del prossimo appuntamento" style={style}>
      <Skeleton altezza={altezzaSkeletonCard} raggio="card" />
    </GruppoSkeleton>
  );
}
