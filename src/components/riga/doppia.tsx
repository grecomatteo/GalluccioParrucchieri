// Una riga che non si tocca, con due testi: a sinistra di cosa si parla, a destra quanto o come
// ("Martedì – venerdì   9:00 – 19:30", "Durata   30 min"). Se non ci stanno, il secondo va sotto.
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { tema } from '@/theme';

export type PropsRigaDoppia = {
  /** Letta tutta insieme dallo screen reader: "Lunedì: chiuso". */
  etichetta: string;
  sinistra: ReactNode;
  destra: ReactNode;
  /** Più alta, nelle card dove è l'unico contenuto. */
  ampia?: boolean;
  separatore?: boolean;
  testID?: string;
};

export function RigaDoppia({
  etichetta,
  sinistra,
  destra,
  ampia = false,
  separatore = true,
  testID,
}: PropsRigaDoppia) {
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={etichetta}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        columnGap: tema.spazio.m,
        rowGap: tema.spazio.xxs,
        paddingVertical: ampia ? tema.spazio.m : tema.spazio.s,
        borderBottomWidth: separatore ? 1 : 0,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      {sinistra}
      {destra}
    </View>
  );
}
