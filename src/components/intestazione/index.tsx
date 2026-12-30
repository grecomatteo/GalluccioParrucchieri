// La testa di una pagina: il titolo grande e, sotto, la frase che dice a cosa serve. Lo spazio tra i
// due è uguale ovunque. Un testo semplice diventa la frase; per altro (il conto, un avatar) si passa
// quello che serve. La scritta piccola sopra ("Salone") è della `Testata`, non di questa.
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Testo, Titolo } from '@/components/testo';
import { tema } from '@/theme';
import { useFinestraPiccola, useInColonna } from '@/theme/scala-sito';

export type PropsIntestazione = {
  /** Con il punto finale: "Barbieri." */
  titolo: string;
  /** Per lo screen reader, se la scritta è abbreviata ("Gio 10 dic."). */
  etichetta?: string;
  /** `m` per le pagine, `l` per i passi di un percorso (prenotare, accedere). */
  livello?: 'm' | 'l';
  /** Su un fondo oro (la conferma): titolo e frase scuri. */
  suOro?: boolean;
  children?: ReactNode;
  /** Il comando della pagina, a destra del titolo ("+", "Leggi QR"); se non ci sta va sotto. */
  azione?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Intestazione({
  titolo,
  etichetta,
  livello = 'm',
  suOro = false,
  children,
  azione,
  style,
  testID,
}: PropsIntestazione) {
  const stretta = useFinestraPiccola();
  const testoGrande = useInColonna();
  const vaACapo = stretta || testoGrande;
  const testo = (
    <Titolo livello={livello} colore={suOro ? 'suOro' : undefined} accessibilityLabel={etichetta}>
      {titolo}
    </Titolo>
  );
  return (
    <View testID={testID} style={[{ gap: tema.spazio.xs }, style]}>
      {azione ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: tema.spazio.s,
            rowGap: tema.spazio.xs,
          }}
        >
          {testo}
          {/* Più alto del titolo: accanto sporge sopra e sotto, così il titolo resta dov'è nelle altre
              pagine. Dove può andare a capo non sporge, o coprirebbe il titolo. */}
          <View style={vaACapo ? undefined : { marginVertical: -tema.spazio.xs }}>{azione}</View>
        </View>
      ) : (
        testo
      )}
      {typeof children === 'string' ? (
        <Testo stile={suOro ? 'riga' : 'corpo'} colore={suOro ? 'suOro' : 'testoSecondario'}>
          {children}
        </Testo>
      ) : (
        children
      )}
    </View>
  );
}
